import {estimateCostUsd} from '../../shared/newt-logic';
import {ProviderResponse, ThinkingLevelSetting} from '../../shared/newt-types';
import {AdapterGenerateRequest, AdapterStreamCallbacks, ProviderAdapter} from './types';

export class AnthropicAdapter implements ProviderAdapter {
  readonly id = 'anthropic' as const;
  readonly name = 'Claude';
  readonly envVarName = 'ANTHROPIC_API_KEY';
  readonly capabilities = {
    streaming: true,
    thinking: true,
    toolCalling: true,
    structuredJson: false,
    supportedThinkingLevels: ['low', 'medium', 'high'] as ThinkingLevelSetting[],
  };

  isConfigured(): boolean {
    const key = process.env['ANTHROPIC_API_KEY'];
    return Boolean(key && key.trim().length > 0 && key !== 'MY_ANTHROPIC_API_KEY');
  }

  private buildBody(req: AdapterGenerateRequest, stream: boolean): Record<string, unknown> {
    const budget =
      req.thinkingLevel === 'high' ? 4096 : req.thinkingLevel === 'medium' ? 2048 : 1024;
    const body: Record<string, unknown> = {
      model: req.modelId,
      max_tokens: Math.max(req.maxOutputTokens, req.thinkingEnabled ? budget + 1024 : req.maxOutputTokens),
      system: req.systemInstruction,
      messages: [{role: 'user', content: req.prompt}],
      stream,
    };

    if (req.thinkingEnabled) {
      body['thinking'] = {
        type: 'enabled',
        budget_tokens: budget,
      };
    }

    if (req.toolCallingEnabled) {
      body['tools'] = [
        {
          name: 'record_architecture_risk',
          description: 'Log an architectural or safety concern during review.',
          input_schema: {
            type: 'object',
            properties: {
              severity: {type: 'string'},
              finding: {type: 'string'},
            },
            required: ['severity', 'finding'],
          },
        },
      ];
    }

    return body;
  }

  async generate(req: AdapterGenerateRequest): Promise<ProviderResponse> {
    const start = Date.now();
    if (!this.isConfigured()) {
      return {
        providerId: 'anthropic',
        modelId: req.modelId,
        roleLabel: 'Systems Reviewer & Safety Analyst',
        ok: false,
        text: '',
        errorCode: 'PROVIDER_NOT_CONFIGURED',
        errorMessage: 'ANTHROPIC_API_KEY is not configured in the server environment.',
        promptTokens: 0,
        completionTokens: 0,
        estimatedCostUsd: 0,
        latencyMs: Date.now() - start,
      };
    }

    try {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': process.env['ANTHROPIC_API_KEY'] ?? '',
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify(this.buildBody(req, false)),
      });

      const data = (await res.json()) as Record<string, unknown>;
      if (!res.ok) {
        const errObj = data['error'] as Record<string, unknown> | undefined;
        throw new Error(String(errObj?.['message'] ?? `Anthropic HTTP ${res.status}`));
      }

      const contentBlocks = (data['content'] as Record<string, unknown>[]) ?? [];
      const thinkingSummary = contentBlocks
        .filter((b) => b['type'] === 'thinking')
        .map((b) => String(b['thinking'] ?? ''))
        .join('\n')
        .trim();
      const text = contentBlocks
        .filter((b) => b['type'] === 'text')
        .map((b) => String(b['text'] ?? ''))
        .join('\n');

      const usage = (data['usage'] as Record<string, unknown>) ?? {};
      const promptTokens = Number(usage['input_tokens'] ?? 0);
      const completionTokens = Number(usage['output_tokens'] ?? 0);

      return {
        providerId: 'anthropic',
        modelId: req.modelId,
        roleLabel: 'Systems Reviewer & Safety Analyst',
        ok: true,
        text,
        thinkingSummary: thinkingSummary || undefined,
        promptTokens,
        completionTokens,
        estimatedCostUsd: estimateCostUsd('anthropic', req.modelId, promptTokens, completionTokens),
        latencyMs: Date.now() - start,
      };
    } catch (error) {
      return {
        providerId: 'anthropic',
        modelId: req.modelId,
        roleLabel: 'Systems Reviewer & Safety Analyst',
        ok: false,
        text: '',
        errorCode: 'UPSTREAM_ERROR',
        errorMessage: error instanceof Error ? error.message : 'Anthropic API call failed.',
        promptTokens: 0,
        completionTokens: 0,
        estimatedCostUsd: 0,
        latencyMs: Date.now() - start,
      };
    }
  }

  async stream(req: AdapterGenerateRequest, callbacks: AdapterStreamCallbacks): Promise<ProviderResponse> {
    const start = Date.now();
    if (!this.isConfigured()) {
      return {
        providerId: 'anthropic',
        modelId: req.modelId,
        roleLabel: 'Systems Reviewer & Safety Analyst',
        ok: false,
        text: '',
        errorCode: 'PROVIDER_NOT_CONFIGURED',
        errorMessage: 'ANTHROPIC_API_KEY is not configured in the server environment.',
        promptTokens: 0,
        completionTokens: 0,
        estimatedCostUsd: 0,
        latencyMs: Date.now() - start,
      };
    }

    try {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': process.env['ANTHROPIC_API_KEY'] ?? '',
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify(this.buildBody(req, true)),
      });

      if (!res.ok || !res.body) {
        const errText = await res.text();
        throw new Error(errText || `Anthropic stream HTTP ${res.status}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let fullText = '';
      let thinkingText = '';
      let promptTokens = 0;
      let completionTokens = 0;

      while (true) {
        const {done, value} = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, {stream: true});
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith('data:')) continue;
          try {
            const parsed = JSON.parse(trimmed.slice(5).trim()) as Record<string, unknown>;
            const type = parsed['type'];
            if (type === 'content_block_delta') {
              const delta = (parsed['delta'] as Record<string, unknown>) ?? {};
              if (delta['type'] === 'text_delta' && typeof delta['text'] === 'string') {
                fullText += delta['text'];
                callbacks.onChunk(delta['text']);
              } else if (delta['type'] === 'thinking_delta' && typeof delta['thinking'] === 'string') {
                thinkingText += delta['thinking'];
                callbacks.onThinking?.(delta['thinking']);
              }
            } else if (type === 'message_start') {
              const msg = (parsed['message'] as Record<string, unknown>) ?? {};
              const usage = (msg['usage'] as Record<string, unknown>) ?? {};
              promptTokens = Number(usage['input_tokens'] ?? promptTokens);
            } else if (type === 'message_delta') {
              const usage = (parsed['usage'] as Record<string, unknown>) ?? {};
              completionTokens = Number(usage['output_tokens'] ?? completionTokens);
            }
          } catch {
            // ignore non-JSON SSE lines
          }
        }
      }

      return {
        providerId: 'anthropic',
        modelId: req.modelId,
        roleLabel: 'Systems Reviewer & Safety Analyst',
        ok: true,
        text: fullText,
        thinkingSummary: thinkingText.trim() || undefined,
        promptTokens,
        completionTokens,
        estimatedCostUsd: estimateCostUsd('anthropic', req.modelId, promptTokens, completionTokens),
        latencyMs: Date.now() - start,
      };
    } catch (error) {
      return {
        providerId: 'anthropic',
        modelId: req.modelId,
        roleLabel: 'Systems Reviewer & Safety Analyst',
        ok: false,
        text: '',
        errorCode: 'UPSTREAM_ERROR',
        errorMessage: error instanceof Error ? error.message : 'Anthropic stream failed.',
        promptTokens: 0,
        completionTokens: 0,
        estimatedCostUsd: 0,
        latencyMs: Date.now() - start,
      };
    }
  }
}
