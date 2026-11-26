import {CommonModule} from '@angular/common';
import {ChangeDetectionStrategy, Component, computed, inject, signal} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {DomSanitizer, SafeHtml} from '@angular/platform-browser';
import {AiApiService} from '../services/ai-api.service';
import {NewtStateService} from '../services/newt-state.service';
import {SandboxExecutionResult, SandboxRunnerService} from '../services/sandbox-runner.service';
import {CodeLanguage, ProviderId} from '../../shared/newt-types';

interface LangTemplate {
  id: CodeLanguage;
  label: string;
  ext: string;
  sample: string;
}

const LANG_TEMPLATES: LangTemplate[] = [
  {
    id: 'javascript',
    label: 'JavaScript',
    ext: 'js',
    sample: `function computeWeightedConsensus(scores) {
  const total = scores.reduce((acc, s) => acc + s.weight, 0);
  const weighted = scores.reduce((acc, s) => acc + s.value * s.weight, 0);
  return Number((weighted / total).toFixed(4));
}

const result = computeWeightedConsensus([
  { value: 0.94, weight: 0.4 },
  { value: 0.89, weight: 0.3 },
  { value: 0.92, weight: 0.3 },
]);
console.log('Consensus score:', result);`,
  },
  {
    id: 'typescript',
    label: 'TypeScript',
    ext: 'ts',
    sample: `interface ModelBid {
  provider: string;
  latencyMs: number;
  confidence: number;
}

function selectFastest(bids: ModelBid[]): ModelBid {
  return [...bids].sort((a, b) => a.latencyMs - b.latencyMs)[0];
}

const winner = selectFastest([
  { provider: 'google', latencyMs: 240, confidence: 0.92 },
  { provider: 'openai', latencyMs: 410, confidence: 0.95 },
]);
console.log('Selected:', winner);`,
  },
  {
    id: 'python',
    label: 'Python',
    ext: 'py',
    sample: `def verify_quorum(votes: list[bool], threshold: float = 0.66) -> bool:
    if not votes:
        return False
    approval_ratio = sum(1 for v in votes if v) / len(votes)
    return approval_ratio >= threshold

print("Quorum passed:", verify_quorum([True, True, False, True]))`,
  },
  {
    id: 'java',
    label: 'Java',
    ext: 'java',
    sample: `public class ConsensusGate {
    public static boolean isApproved(int approvals, int total) {
        return total > 0 && (approvals * 1.0 / total) >= 0.66;
    }

    public static void main(String[] args) {
        System.out.println("Approved: " + isApproved(3, 4));
    }
}`,
  },
  {
    id: 'cpp',
    label: 'C++',
    ext: 'cpp',
    sample: `#include <iostream>
#include <vector>

double meanLatency(const std::vector<int>& samples) {
    long sum = 0;
    for (int ms : samples) sum += ms;
    return samples.empty() ? 0.0 : static_cast<double>(sum) / samples.size();
}

int main() {
    std::cout << meanLatency({180, 220, 195}) << std::endl;
    return 0;
}`,
  },
  {
    id: 'html_css',
    label: 'HTML & CSS',
    ext: 'html',
    sample: `<!doctype html>
<html>
<head>
<style>
  body { font-family: system-ui, sans-serif; margin: 24px; background: #0b1120; color: #e2e8f0; }
  .card { padding: 20px; border-radius: 14px; border: 1px solid rgba(255,255,255,0.14); background: rgba(30,41,59,0.65); }
  h2 { margin: 0 0 8px; font-size: 18px; }
  p { margin: 0; font-size: 14px; color: #94a3b8; }
</style>
</head>
<body>
  <div class="card">
    <h2>NEWT Isolated Preview</h2>
    <p>Rendered inside a strict sandboxed iframe without parent-origin access.</p>
  </div>
</body>
</html>`,
  },
  {
    id: 'sql',
    label: 'SQL',
    ext: 'sql',
    sample: `SELECT provider, model, role, cost_per_1m FROM ai_models LIMIT 4;`,
  },
];

const KEYWORD_RE = /\b(const|let|var|function|return|if|else|for|while|class|interface|type|public|static|void|int|double|bool|boolean|def|import|from|SELECT|FROM|WHERE|LIMIT|INSERT|CREATE|TABLE|true|false|null|None|True|False)\b/g;

@Component({
  selector: 'app-code-lab',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-6">
      <header class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 class="text-2xl font-semibold text-slate-900 dark:text-white">Code Laboratory</h1>
          <p class="text-sm text-slate-600 dark:text-slate-300">
            Write, inspect syntax, test in an isolated browser sandbox, review with AI, and download project files.
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            (click)="runSandbox()"
            [disabled]="runningSandbox()"
            class="px-4 py-2 rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-950 text-xs font-medium hover:opacity-90 cursor-pointer whitespace-nowrap shrink-0"
          >
            {{ runningSandbox() ? 'Running...' : 'Run in Sandbox' }}
          </button>
          <button
            type="button"
            (click)="downloadSource()"
            class="px-4 py-2 rounded-xl bg-white/90 dark:bg-white/5 border border-slate-300 dark:border-white/15 text-xs font-medium text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer whitespace-nowrap shrink-0"
          >
            Download File
          </button>
          <button
            type="button"
            (click)="commitCodeVersion()"
            class="px-4 py-2 rounded-xl bg-white/90 dark:bg-white/5 border border-slate-300 dark:border-white/15 text-xs font-medium text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer whitespace-nowrap shrink-0"
          >
            Save Version
          </button>
        </div>
      </header>

      <!-- Language Tabs + AI Reviewer Bar -->
      <section class="glass-panel rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div class="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Code Laboratory languages">
          @for (lang of languages; track lang.id) {
            <button
              type="button"
              role="tab"
              [attr.aria-selected]="selectedLanguage() === lang.id"
              (click)="selectLanguage(lang.id)"
              class="px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
              [class]="selectedLanguage() === lang.id
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5'"
            >
              {{ lang.label }}
            </button>
          }
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <select
            aria-label="Select AI provider for Code Laboratory"
            [ngModel]="aiProviderId()"
            (ngModelChange)="aiProviderId.set($event)"
            class="rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-white/10 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
          >
            @for (p of state.providers(); track p.id) {
              <option [value]="p.id">{{ p.name }}</option>
            }
          </select>
          <button
            type="button"
            (click)="runAiAssist('review')"
            [disabled]="aiWorking()"
            class="px-3 py-1.5 rounded-lg bg-white/90 dark:bg-white/5 border border-slate-300 dark:border-white/10 text-xs font-medium text-slate-900 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer whitespace-nowrap"
          >
            AI Review
          </button>
          <button
            type="button"
            (click)="runAiAssist('debug')"
            [disabled]="aiWorking()"
            class="px-3 py-1.5 rounded-lg bg-white/90 dark:bg-white/5 border border-slate-300 dark:border-white/10 text-xs font-medium text-slate-900 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer whitespace-nowrap"
          >
            AI Debug
          </button>
          <button
            type="button"
            (click)="runAiAssist('tests')"
            [disabled]="aiWorking()"
            class="px-3 py-1.5 rounded-lg bg-white/90 dark:bg-white/5 border border-slate-300 dark:border-white/10 text-xs font-medium text-slate-900 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer whitespace-nowrap"
          >
            Generate Tests
          </button>
        </div>
      </section>

      <!-- Editor + Syntax Highlighted View -->
      <div class="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <section class="glass-panel rounded-2xl p-4 space-y-2">
          <div class="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <label for="codelab-editor" class="font-medium text-slate-800 dark:text-slate-200">
              Source Editor ({{ currentLangMeta().ext }})
            </label>
            <span class="tabular-nums">{{ codeLines().length }} lines</span>
          </div>
          <textarea
            id="codelab-editor"
            [(ngModel)]="codeText"
            (ngModelChange)="codeSignal.set($event)"
            rows="15"
            spellcheck="false"
            class="code-editor w-full rounded-xl bg-slate-950 text-slate-100 border border-slate-800 p-4 text-xs leading-6 focus:outline-none focus:ring-2 focus:ring-sky-500"
          ></textarea>
        </section>

        <section class="glass-panel rounded-2xl p-4 space-y-2">
          <div class="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span class="font-medium text-slate-800 dark:text-slate-200">Syntax Highlighted View</span>
            <span>Read-only AST Tokenized Preview</span>
          </div>
          <div class="rounded-xl bg-slate-950 text-slate-100 border border-slate-800 p-4 text-xs leading-6 overflow-auto max-h-[396px] font-mono">
            @for (line of highlightedLines(); track $index) {
              <div class="flex gap-3">
                <span class="select-none text-slate-600 w-7 text-right tabular-nums shrink-0">{{ $index + 1 }}</span>
                <span class="whitespace-pre-wrap break-words min-w-0">
                  @for (tok of line; track $index) {
                    <span [class]="tok.cls">{{ tok.text }}</span>
                  }
                </span>
              </div>
            }
          </div>
        </section>
      </div>

      <!-- Sandbox Output + AI Feedback -->
      <div class="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <section class="glass-panel rounded-2xl p-5 space-y-3" data-testid="sandbox-output">
          <div class="flex items-center justify-between gap-2">
            <h2 class="text-base font-semibold text-slate-900 dark:text-white">Isolated Sandbox Output</h2>
            @if (sandboxResult(); as res) {
              <span class="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {{ res.executedIn }} · {{ res.durationMs }}ms
              </span>
            }
          </div>

          @if (sandboxResult(); as res) {
            @if (res.stdout.length > 0) {
              <pre class="rounded-xl bg-slate-950 text-emerald-300 p-3.5 text-xs overflow-x-auto whitespace-pre-wrap">{{ res.stdout.join('\n') }}</pre>
            }
            @if (res.stderr.length > 0) {
              <pre class="rounded-xl bg-amber-950/60 text-amber-200 p-3.5 text-xs overflow-x-auto whitespace-pre-wrap">{{ res.stderr.join('\n') }}</pre>
            }
            @if (res.sqlRows && res.sqlRows.length > 0) {
              <div class="overflow-x-auto rounded-xl border border-slate-200 dark:border-white/10">
                <table class="w-full text-left text-xs">
                  <thead class="bg-slate-100 dark:bg-white/5">
                    <tr>
                      @for (col of sqlColumns(res.sqlRows); track col) {
                        <th class="px-3 py-2 font-medium text-slate-700 dark:text-slate-200">{{ col }}</th>
                      }
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-200 dark:divide-white/10">
                    @for (row of res.sqlRows; track $index) {
                      <tr>
                        @for (col of sqlColumns(res.sqlRows); track col) {
                          <td class="px-3 py-2 font-mono text-slate-800 dark:text-slate-200">{{ row[col] }}</td>
                        }
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            }
            @if (safeHtmlPreview(); as htmlDoc) {
              <iframe
                title="Isolated HTML and CSS preview"
                sandbox="allow-scripts"
                [srcdoc]="htmlDoc"
                class="w-full h-48 rounded-xl border border-slate-200 dark:border-white/10 bg-white"
              ></iframe>
            }
          } @else {
            <p class="text-xs text-slate-500 dark:text-slate-400">
              Click "Run in Sandbox" to inspect or execute code safely without touching the production Node.js server.
            </p>
          }
        </section>

        <section class="glass-panel rounded-2xl p-5 space-y-3">
          <div class="flex items-center justify-between">
            <h2 class="text-base font-semibold text-slate-900 dark:text-white">AI Review, Debug &amp; Test Assistant</h2>
            @if (aiWorking()) {
              <span class="text-xs text-sky-600 dark:text-sky-400">Analyzing...</span>
            }
          </div>
          @if (aiFeedback()) {
            <div class="rounded-xl glass-surface p-4 text-xs text-slate-800 dark:text-slate-100 whitespace-pre-wrap leading-relaxed max-h-[320px] overflow-y-auto">{{ aiFeedback() }}</div>
          } @else {
            <p class="text-xs text-slate-500 dark:text-slate-400">
              Use AI Review, AI Debug, or Generate Tests to run an official model audit on the active buffer.
            </p>
          }
        </section>
      </div>
    </div>
  `,
})
export class CodeLabComponent {
  readonly state = inject(NewtStateService);
  private readonly sandbox = inject(SandboxRunnerService);
  private readonly api = inject(AiApiService);
  private readonly sanitizer = inject(DomSanitizer);

  readonly languages = LANG_TEMPLATES;
  readonly selectedLanguage = signal<CodeLanguage>('javascript');
  codeText = LANG_TEMPLATES[0].sample;
  readonly codeSignal = signal(LANG_TEMPLATES[0].sample);
  readonly aiProviderId = signal<ProviderId>('google');

  readonly runningSandbox = signal(false);
  readonly sandboxResult = signal<SandboxExecutionResult | null>(null);
  readonly safeHtmlPreview = signal<SafeHtml | null>(null);
  readonly aiWorking = signal(false);
  readonly aiFeedback = signal<string | null>(null);

  readonly currentLangMeta = computed(
    () => this.languages.find((l) => l.id === this.selectedLanguage()) ?? LANG_TEMPLATES[0],
  );

  readonly codeLines = computed(() => this.codeSignal().split(/\r?\n/));

  readonly highlightedLines = computed(() =>
    this.codeLines().map((line) => this.tokenizeLine(line)),
  );

  selectLanguage(lang: CodeLanguage): void {
    this.selectedLanguage.set(lang);
    const tpl = this.languages.find((l) => l.id === lang);
    if (tpl) {
      this.codeText = tpl.sample;
      this.codeSignal.set(tpl.sample);
    }
    this.sandboxResult.set(null);
    this.safeHtmlPreview.set(null);
  }

  private tokenizeLine(line: string): {text: string; cls: string}[] {
    if (!line) return [{text: ' ', cls: ''}];
    const trimmed = line.trimStart();
    if (trimmed.startsWith('//') || trimmed.startsWith('#') || trimmed.startsWith('--')) {
      return [{text: line, cls: 'text-slate-500 italic'}];
    }

    const tokens: {text: string; cls: string}[] = [];
    let lastIndex = 0;
    KEYWORD_RE.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = KEYWORD_RE.exec(line)) !== null) {
      if (match.index > lastIndex) {
        tokens.push({text: line.slice(lastIndex, match.index), cls: 'text-slate-100'});
      }
      tokens.push({text: match[0], cls: 'text-sky-400 font-medium'});
      lastIndex = match.index + match[0].length;
    }
    if (lastIndex < line.length) {
      tokens.push({text: line.slice(lastIndex), cls: 'text-slate-100'});
    }
    return tokens;
  }

  async runSandbox(): Promise<void> {
    this.runningSandbox.set(true);
    try {
      const res = await this.sandbox.runInIsolatedSandbox(this.selectedLanguage(), this.codeText);
      this.sandboxResult.set(res);
      if (res.htmlPreview) {
        // Rendered inside <iframe sandbox="allow-scripts"> with no allow-same-origin
        this.safeHtmlPreview.set(this.sanitizer.bypassSecurityTrustHtml(res.htmlPreview));
      } else {
        this.safeHtmlPreview.set(null);
      }
    } finally {
      this.runningSandbox.set(false);
    }
  }

  sqlColumns(rows: Record<string, string | number | boolean | null>[]): string[] {
    return rows.length > 0 ? Object.keys(rows[0]) : [];
  }

  downloadSource(): void {
    const ext = this.currentLangMeta().ext;
    const blob = new Blob([this.codeText], {type: 'text/plain;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `newt_snippet.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async commitCodeVersion(): Promise<void> {
    await this.state.addMemoryEntry({
      category: 'code_version',
      title: `Code Lab · ${this.currentLangMeta().label} Snapshot`,
      content: this.codeText,
      providerId: 'founder',
      approvedByFounder: true,
      language: this.selectedLanguage(),
      versionTag: `v${Date.now().toString().slice(-4)}`,
    });
  }

  async runAiAssist(action: 'review' | 'debug' | 'tests'): Promise<void> {
    const provider = this.state.providers().find((p) => p.id === this.aiProviderId());
    if (!provider) return;
    this.aiWorking.set(true);
    this.aiFeedback.set(null);

    const taskDesc =
      action === 'review'
        ? 'Perform a thorough code review focusing on correctness, edge cases, and security.'
        : action === 'debug'
          ? 'Identify potential runtime bugs, off-by-one errors, or failure modes and show corrected code.'
          : 'Write deterministic unit tests covering normal and edge cases for this code.';

    try {
      const resp = await this.api.generateSingle({
        provider,
        prompt: `Language: ${this.currentLangMeta().label}\nTask: ${taskDesc}\n\nCode:\n${this.codeText}`,
        systemInstruction: 'You are a senior software engineer in PROJECT NEWT Code Laboratory.',
      });
      this.state.recordProviderOutcome(resp, 'code_lab');
      this.aiFeedback.set(resp.ok ? resp.text : resp.errorMessage ?? 'Request failed.');
      if (resp.ok && action === 'tests') {
        await this.state.addMemoryEntry({
          category: 'test_result',
          title: `Generated ${this.currentLangMeta().label} Tests (${provider.name})`,
          content: resp.text,
          providerId: provider.id,
          approvedByFounder: false,
          language: this.selectedLanguage(),
        });
      }
    } catch (error) {
      this.aiFeedback.set(error instanceof Error ? error.message : 'AI assist failed.');
    } finally {
      this.aiWorking.set(false);
    }
  }
}
