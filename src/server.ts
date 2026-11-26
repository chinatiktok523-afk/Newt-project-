import {
  AngularNodeAppEngine,
  createNodeRequestHandler,
  isMainModule,
  writeResponseToNodeResponse,
} from '@angular/ssr/node';
import express from 'express';
import {join} from 'node:path';
import {analyzeCodeForSandbox} from './shared/newt-logic';
import {CodeLanguage, CollaborationMode, ProviderId} from './shared/newt-types';
import {
  ProviderRuntimeSetting,
  runMultiAiOrchestration,
} from './server/collaboration-engine';
import {
  enforceLimitsAndRecordRequest,
  getCallerGovernance,
  recordCallerSpend,
  resolveCallerIdentity,
  updateCallerGovernance,
} from './server/governance';
import {getAllProviderAdapters, getProviderAdapter} from './server/providers/registry';

const browserDistFolder = join(import.meta.dirname, '../browser');

const app = express();
const angularApp = new AngularNodeAppEngine();

app.use(express.json({limit: '1mb'}));

function isProviderId(val: unknown): val is ProviderId {
  return val === 'openai' || val === 'anthropic' || val === 'google' || val === 'deepseek';
}

function getCorsOrigin(req: express.Request): string | null {
  const origin = req.headers.origin;
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  if (!origin || !host) return null;
  try {
    const parsed = new URL(origin);
    if (parsed.host === host) {
      return origin;
    }
  } catch {
    return null;
  }
  return null;
}

app.use('/api', (req, res, next) => {
  const allowedOrigin = getCorsOrigin(req);
  if (allowedOrigin) {
    res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

app.get('/api/providers/status', async (req, res) => {
  try {
    const caller = await resolveCallerIdentity(req);
    const gov = getCallerGovernance(caller.key);
    const adapters = getAllProviderAdapters().map((a) => ({
      id: a.id,
      name: a.name,
      envVarName: a.envVarName,
      configuredOnServer: a.isConfigured(),
      enabled: gov.enabledProviders[a.id],
      capabilities: a.capabilities,
    }));
    res.json({
      authenticated: caller.authenticated,
      uid: caller.uid,
      providers: adapters,
      governance: gov.governance,
      spentUsd: gov.spentUsd,
    });
  } catch (error) {
    res.status(401).json({
      error: error instanceof Error ? error.message : 'Unauthorized',
    });
  }
});

app.post('/api/governance', async (req, res) => {
  try {
    const caller = await resolveCallerIdentity(req);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const updated = updateCallerGovernance(caller.key, {
      spendingLimitUsd:
        typeof body['spendingLimitUsd'] === 'number' ? body['spendingLimitUsd'] : undefined,
      rateLimitPerMinute:
        typeof body['rateLimitPerMinute'] === 'number' ? body['rateLimitPerMinute'] : undefined,
      theme: body['theme'] === 'dark' || body['theme'] === 'light' ? body['theme'] : undefined,
      enabledProviders:
        typeof body['enabledProviders'] === 'object' && body['enabledProviders'] !== null
          ? (body['enabledProviders'] as Partial<Record<ProviderId, boolean>>)
          : undefined,
    });
    res.json({
      governance: updated.governance,
      enabledProviders: updated.enabledProviders,
      spentUsd: updated.spentUsd,
    });
  } catch (error) {
    res.status(401).json({error: error instanceof Error ? error.message : 'Unauthorized'});
  }
});

app.post('/api/providers/test', async (req, res) => {
  try {
    const caller = await resolveCallerIdentity(req);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const providerId = body['providerId'];
    const modelId = typeof body['modelId'] === 'string' ? body['modelId'].slice(0, 100) : '';
    if (!isProviderId(providerId) || !modelId) {
      res.status(400).json({error: 'Valid providerId and modelId are required.'});
      return;
    }

    const limitCheck = enforceLimitsAndRecordRequest(caller.key);
    if (!limitCheck.allowed) {
      res.status(429).json({error: limitCheck.reason});
      return;
    }

    const adapter = getProviderAdapter(providerId);
    const result = await adapter.generate({
      modelId,
      prompt: 'Reply with exactly: NEWT_CONNECTIVITY_OK',
      systemInstruction: 'Respond concisely.',
      thinkingEnabled: false,
      thinkingLevel: 'low',
      toolCallingEnabled: false,
      maxOutputTokens: 64,
    });
    recordCallerSpend(caller.key, result.estimatedCostUsd);
    res.json(result);
  } catch (error) {
    res.status(401).json({error: error instanceof Error ? error.message : 'Unauthorized'});
  }
});

app.post('/api/ai/generate', async (req, res) => {
  try {
    const caller = await resolveCallerIdentity(req);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const providerId = body['providerId'];
    const modelId = typeof body['modelId'] === 'string' ? body['modelId'].slice(0, 100) : '';
    const prompt = typeof body['prompt'] === 'string' ? body['prompt'].slice(0, 24000) : '';
    const systemInstruction =
      typeof body['systemInstruction'] === 'string'
        ? body['systemInstruction'].slice(0, 4000)
        : 'You are a collaborator inside PROJECT NEWT.';

    if (!isProviderId(providerId) || !modelId || !prompt.trim()) {
      res.status(400).json({error: 'providerId, modelId, and non-empty prompt are required.'});
      return;
    }

    const gov = getCallerGovernance(caller.key);
    if (!gov.enabledProviders[providerId]) {
      res.status(403).json({error: `${providerId} is currently disabled by the founder.`});
      return;
    }

    const limitCheck = enforceLimitsAndRecordRequest(caller.key);
    if (!limitCheck.allowed) {
      res.status(429).json({error: limitCheck.reason});
      return;
    }

    const adapter = getProviderAdapter(providerId);
    const response = await adapter.generate({
      modelId,
      prompt,
      systemInstruction,
      thinkingEnabled: Boolean(body['thinkingEnabled']),
      thinkingLevel:
        typeof body['thinkingLevel'] === 'string'
          ? (body['thinkingLevel'] as 'minimal' | 'low' | 'medium' | 'high' | 'xhigh')
          : 'medium',
      toolCallingEnabled: Boolean(body['toolCallingEnabled']),
      maxOutputTokens:
        typeof body['maxOutputTokens'] === 'number'
          ? Math.min(8192, Math.max(128, body['maxOutputTokens']))
          : 2048,
    });

    recordCallerSpend(caller.key, response.estimatedCostUsd);
    res.status(response.ok ? 200 : 422).json(response);
  } catch (error) {
    res.status(401).json({error: error instanceof Error ? error.message : 'Unauthorized'});
  }
});

app.post('/api/ai/stream', async (req, res) => {
  try {
    const caller = await resolveCallerIdentity(req);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const providerId = body['providerId'];
    const modelId = typeof body['modelId'] === 'string' ? body['modelId'].slice(0, 100) : '';
    const prompt = typeof body['prompt'] === 'string' ? body['prompt'].slice(0, 24000) : '';
    const systemInstruction =
      typeof body['systemInstruction'] === 'string'
        ? body['systemInstruction'].slice(0, 4000)
        : 'You are a collaborator inside PROJECT NEWT.';

    if (!isProviderId(providerId) || !modelId || !prompt.trim()) {
      res.status(400).json({error: 'providerId, modelId, and non-empty prompt are required.'});
      return;
    }

    const gov = getCallerGovernance(caller.key);
    if (!gov.enabledProviders[providerId]) {
      res.status(403).json({error: `${providerId} is currently disabled by the founder.`});
      return;
    }

    const limitCheck = enforceLimitsAndRecordRequest(caller.key);
    if (!limitCheck.allowed) {
      res.status(429).json({error: limitCheck.reason});
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
    res.write(': stream-open\n\n');

    const adapter = getProviderAdapter(providerId);
    const result = await adapter.stream(
      {
        modelId,
        prompt,
        systemInstruction,
        thinkingEnabled: Boolean(body['thinkingEnabled']),
        thinkingLevel:
          typeof body['thinkingLevel'] === 'string'
            ? (body['thinkingLevel'] as 'minimal' | 'low' | 'medium' | 'high' | 'xhigh')
            : 'medium',
        toolCallingEnabled: Boolean(body['toolCallingEnabled']),
        maxOutputTokens:
          typeof body['maxOutputTokens'] === 'number'
            ? Math.min(8192, Math.max(128, body['maxOutputTokens']))
            : 2048,
      },
      {
        onChunk: (delta) => {
          res.write(`event: delta\ndata: ${JSON.stringify({text: delta})}\n\n`);
        },
        onThinking: (deltaThinking) => {
          res.write(`event: thinking\ndata: ${JSON.stringify({text: deltaThinking})}\n\n`);
        },
      },
    );

    recordCallerSpend(caller.key, result.estimatedCostUsd);
    res.write(`event: done\ndata: ${JSON.stringify(result)}\n\n`);
    res.end();
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Stream request failed.';
    if (res.headersSent) {
      res.write(
        `event: done\ndata: ${JSON.stringify({
          providerId: 'google',
          modelId: '',
          roleLabel: 'Stream Error',
          ok: false,
          text: '',
          errorCode: 'STREAM_ERROR',
          errorMessage: message,
          promptTokens: 0,
          completionTokens: 0,
          estimatedCostUsd: 0,
          latencyMs: 0,
        })}\n\n`,
      );
      res.end();
      return;
    }
    res.status(401).json({error: message});
  }
});

app.post('/api/ai/parallel', async (req, res) => {
  try {
    const caller = await resolveCallerIdentity(req);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const participants = Array.isArray(body['participants'])
      ? (body['participants'] as ProviderRuntimeSetting[])
      : [];
    const contextByProvider = (body['contextByProvider'] ?? {}) as Partial<Record<ProviderId, string>>;
    const prompt = typeof body['prompt'] === 'string' ? body['prompt'].slice(0, 24000) : '';

    if (!prompt.trim() || participants.length === 0) {
      res.status(400).json({error: 'prompt and at least one participant are required.'});
      return;
    }

    const limitCheck = enforceLimitsAndRecordRequest(caller.key);
    if (!limitCheck.allowed) {
      res.status(429).json({error: limitCheck.reason});
      return;
    }

    const gov = getCallerGovernance(caller.key);
    const results = await Promise.all(
      participants.map(async (p) => {
        if (!gov.enabledProviders[p.providerId] || !p.enabled) {
          return {
            providerId: p.providerId,
            modelId: p.modelId,
            roleLabel: 'Parallel Respondent',
            ok: false,
            text: '',
            errorCode: 'PROVIDER_DISABLED',
            errorMessage: `${p.providerId} is disabled by the founder.`,
            promptTokens: 0,
            completionTokens: 0,
            estimatedCostUsd: 0,
            latencyMs: 0,
          };
        }
        const adapter = getProviderAdapter(p.providerId);
        const r = await adapter.generate({
          modelId: p.modelId,
          prompt: contextByProvider[p.providerId] || prompt,
          systemInstruction: `You are ${adapter.name} collaborating in PROJECT NEWT Parallel Mode.`,
          thinkingEnabled: p.thinkingEnabled,
          thinkingLevel: p.thinkingLevel,
          toolCallingEnabled: p.toolCallingEnabled,
          maxOutputTokens: p.maxOutputTokens,
        });
        recordCallerSpend(caller.key, r.estimatedCostUsd);
        return {...r, roleLabel: 'Parallel Respondent'};
      }),
    );

    res.json({responses: results});
  } catch (error) {
    res.status(401).json({error: error instanceof Error ? error.message : 'Unauthorized'});
  }
});

app.post('/api/ai/orchestrate', async (req, res) => {
  try {
    const caller = await resolveCallerIdentity(req);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const mode = body['mode'] as CollaborationMode;
    const prompt = typeof body['prompt'] === 'string' ? body['prompt'].slice(0, 24000) : '';
    const leadProviderId = isProviderId(body['leadProviderId']) ? body['leadProviderId'] : 'openai';
    const participants = Array.isArray(body['participants'])
      ? (body['participants'] as ProviderRuntimeSetting[])
      : [];
    const contextByProvider = (body['contextByProvider'] ?? {}) as Partial<Record<ProviderId, string>>;

    if (!['debate', 'coordinator', 'coding', 'research'].includes(mode) || !prompt.trim()) {
      res.status(400).json({error: 'Valid orchestration mode and prompt are required.'});
      return;
    }

    const limitCheck = enforceLimitsAndRecordRequest(caller.key);
    if (!limitCheck.allowed) {
      res.status(429).json({error: limitCheck.reason});
      return;
    }

    const gov = getCallerGovernance(caller.key);
    const filteredParticipants = participants.map((p) => ({
      ...p,
      enabled: Boolean(p.enabled && gov.enabledProviders[p.providerId]),
    }));

    const outcome = await runMultiAiOrchestration({
      mode: mode as Exclude<CollaborationMode, 'single' | 'parallel'>,
      prompt,
      leadProviderId,
      participants: filteredParticipants,
      contextByProvider,
    });

    for (const stage of outcome.stages) {
      for (const resp of stage.responses) {
        recordCallerSpend(caller.key, resp.estimatedCostUsd);
      }
    }
    if (outcome.finalSynthesis) {
      recordCallerSpend(caller.key, outcome.finalSynthesis.estimatedCostUsd);
    }

    res.json(outcome);
  } catch (error) {
    res.status(401).json({error: error instanceof Error ? error.message : 'Unauthorized'});
  }
});

app.post('/api/sandbox/evaluate', (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const language = body['language'] as CodeLanguage;
  const code = typeof body['code'] === 'string' ? body['code'].slice(0, 64000) : '';
  if (
    !['python', 'javascript', 'typescript', 'java', 'cpp', 'html_css', 'sql'].includes(language)
  ) {
    res.status(400).json({error: 'Unsupported language.'});
    return;
  }
  // Static-only server analysis; untrusted code is never executed on the Node.js server.
  const result = analyzeCodeForSandbox(language, code);
  res.json(result);
});

/**
 * Serve static files from /browser
 */
app.use(
  express.static(browserDistFolder, {
    maxAge: '1y',
    index: false,
    redirect: false,
  }),
);

/**
 * Handle all other requests by rendering the Angular application.
 */
app.use((req, res, next) => {
  angularApp
    .handle(req)
    .then((response) =>
      response ? writeResponseToNodeResponse(response, res) : next(),
    )
    .catch(next);
});

if (isMainModule(import.meta.url) || process.env['pm_id']) {
  const port = process.env['PORT'] || 4000;
  app.listen(port, (error) => {
    if (error) {
      throw error;
    }
    console.log(`Node Express server listening on http://localhost:${port}`);
  });
}

export const reqHandler = createNodeRequestHandler(app);
