import {isPlatformBrowser} from '@angular/common';
import {Injectable, PLATFORM_ID, inject} from '@angular/core';
import {
  StaticCheckResult,
  analyzeCodeForSandbox,
  stripTypeScriptTypesForSandbox,
} from '../../shared/newt-logic';
import {CodeLanguage} from '../../shared/newt-types';

export interface SandboxExecutionResult {
  staticAnalysis: StaticCheckResult;
  stdout: string[];
  stderr: string[];
  sqlRows?: Record<string, string | number | boolean | null>[];
  htmlPreview?: string;
  durationMs: number;
  executedIn: string;
}

@Injectable({providedIn: 'root'})
export class SandboxRunnerService {
  private readonly platformId = inject(PLATFORM_ID);

  async runInIsolatedSandbox(
    language: CodeLanguage,
    code: string,
  ): Promise<SandboxExecutionResult> {
    const started = performance.now();
    const staticAnalysis = analyzeCodeForSandbox(language, code);

    if (!isPlatformBrowser(this.platformId)) {
      return {
        staticAnalysis,
        stdout: [],
        stderr: ['Sandbox execution runs strictly in the isolated browser sandbox.'],
        durationMs: 0,
        executedIn: 'SSR Guard',
      };
    }

    if (language === 'html_css') {
      return {
        staticAnalysis,
        stdout: ['Rendered HTML/CSS inside isolated iframe (sandbox="allow-scripts", no parent origin access).'],
        stderr: staticAnalysis.warnings,
        htmlPreview: code,
        durationMs: Math.round(performance.now() - started),
        executedIn: 'Sandboxed <iframe>',
      };
    }

    if (language === 'javascript' || language === 'typescript') {
      const jsSource =
        language === 'typescript' ? stripTypeScriptTypesForSandbox(code) : code;
      const workerResult = await this.executeInWebWorker(jsSource);
      return {
        staticAnalysis,
        stdout: workerResult.stdout,
        stderr: [...staticAnalysis.warnings, ...workerResult.stderr],
        durationMs: Math.round(performance.now() - started),
        executedIn: 'Isolated Web Worker (network & DOM disabled, 2.5s timeout)',
      };
    }

    if (language === 'sql') {
      const sqlResult = this.evaluateSqlInMemory(code);
      return {
        staticAnalysis,
        stdout: sqlResult.logs,
        stderr: [...staticAnalysis.warnings, ...sqlResult.errors],
        sqlRows: sqlResult.rows,
        durationMs: Math.round(performance.now() - started),
        executedIn: 'Browser In-Memory SQL Evaluator',
      };
    }

    // Python / Java / C++: never executed directly on production server.
    return {
      staticAnalysis,
      stdout: [
        `Static sandbox inspection completed for ${language.toUpperCase()} (${staticAnalysis.lineCount} lines, ${staticAnalysis.byteLength} bytes).`,
        'Server-side shell execution is disabled for security; use AI Code Review or Test Generator for execution trace verification.',
      ],
      stderr: staticAnalysis.warnings,
      durationMs: Math.round(performance.now() - started),
      executedIn: 'Zero-Exec Static Sandbox',
    };
  }

  private executeInWebWorker(jsCode: string): Promise<{stdout: string[]; stderr: string[]}> {
    return new Promise((resolve) => {
      const wrapped = `
        'use strict';
        self.fetch = undefined;
        self.XMLHttpRequest = undefined;
        self.WebSocket = undefined;
        self.importScripts = undefined;
        const __logs = [];
        const __errs = [];
        const console = {
          log: (...args) => __logs.push(args.map(a => typeof a === 'object' ? JSON.stringify(a) : String(a)).join(' ')),
          warn: (...args) => __logs.push('[warn] ' + args.map(String).join(' ')),
          error: (...args) => __errs.push(args.map(String).join(' ')),
        };
        try {
          const fn = new Function('console', ${JSON.stringify(jsCode)});
          const ret = fn(console);
          if (ret !== undefined) __logs.push('=> ' + (typeof ret === 'object' ? JSON.stringify(ret) : String(ret)));
        } catch (err) {
          __errs.push(err && err.message ? err.message : String(err));
        }
        self.postMessage({ stdout: __logs, stderr: __errs });
      `;

      const blob = new Blob([wrapped], {type: 'application/javascript'});
      const url = URL.createObjectURL(blob);
      const worker = new Worker(url);
      let settled = false;

      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          worker.terminate();
          URL.revokeObjectURL(url);
          resolve({
            stdout: [],
            stderr: ['Sandbox execution terminated after 2500ms timeout guard.'],
          });
        }
      }, 2500);

      worker.onmessage = (ev) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          worker.terminate();
          URL.revokeObjectURL(url);
          resolve(ev.data as {stdout: string[]; stderr: string[]});
        }
      };

      worker.onerror = (ev) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          worker.terminate();
          URL.revokeObjectURL(url);
          resolve({
            stdout: [],
            stderr: [ev.message || 'Worker execution error.'],
          });
        }
      };
    });
  }

  private evaluateSqlInMemory(sql: string): {
    logs: string[];
    errors: string[];
    rows: Record<string, string | number | boolean | null>[];
  } {
    const tables: Record<string, Record<string, string | number | boolean | null>[]> = {
      ai_models: [
        {id: 1, provider: 'openai', model: 'gpt-6', role: 'Lead Coordinator', cost_per_1m: 5.0},
        {id: 2, provider: 'anthropic', model: 'claude-sonnet-4-5', role: 'Reviewer', cost_per_1m: 3.0},
        {id: 3, provider: 'google', model: 'gemini-4-hydrogen', role: 'Engineer', cost_per_1m: 0.35},
        {id: 4, provider: 'deepseek', model: 'deepseek-reasoner', role: 'Verifier', cost_per_1m: 0.55},
      ],
      project_decisions: [
        {id: 101, topic: 'Auth Boundary', owner: 'Founder', status: 'Approved'},
        {id: 102, topic: 'Sandbox Policy', owner: 'Claude', status: 'Approved'},
      ],
    };

    const logs: string[] = [];
    const errors: string[] = [];
    let lastRows: Record<string, string | number | boolean | null>[] = [];

    const statements = sql
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean);

    for (const stmt of statements) {
      const selectMatch = /^select\s+(.+?)\s+from\s+([a-zA-Z0-9_]+)(?:\s+where\s+([a-zA-Z0-9_]+)\s*=\s*['"]?([^'";]+)['"]?)?(?:\s+limit\s+(\d+))?/i.exec(
        stmt,
      );
      if (selectMatch) {
        const colsRaw = selectMatch[1].trim();
        const tableName = selectMatch[2];
        const whereCol = selectMatch[3];
        const whereVal = selectMatch[4];
        const limit = selectMatch[5] ? Number(selectMatch[5]) : 50;

        const source = tables[tableName];
        if (!source) {
          errors.push(`Table "${tableName}" does not exist in sandbox (available: ai_models, project_decisions).`);
          continue;
        }
        let filtered = source;
        if (whereCol && whereVal !== undefined) {
          filtered = source.filter((r) => String(r[whereCol]) === whereVal);
        }
        filtered = filtered.slice(0, limit);
        if (colsRaw !== '*') {
          const cols = colsRaw.split(',').map((c) => c.trim());
          filtered = filtered.map((r) => {
            const out: Record<string, string | number | boolean | null> = {};
            for (const c of cols) out[c] = r[c] ?? null;
            return out;
          });
        }
        lastRows = filtered;
        logs.push(`SELECT returned ${filtered.length} row(s) from ${tableName}.`);
      } else {
        logs.push(`Parsed statement safely: ${stmt.slice(0, 64)}...`);
      }
    }

    return {logs, errors, rows: lastRows};
  }
}
