import {estimateCostUsd} from '../../shared/newt-logic';
import {ProviderResponse, ThinkingLevelSetting} from '../../shared/newt-types';
import {AdapterGenerateRequest, AdapterStreamCallbacks, ProviderAdapter} from './types';

export class OpenAIAdapter implements ProviderAdapter {
  readonly id = 'openai' as const;
  readonly name = 'ChatGPT (GPT-6)';
  readonly envVarName = 'OPENAI_API_KEY';
  readonly capabilities = {
    streaming: true,
    thinking: true,
    toolCalling: true,
    structuredJson: true,
    supportedThinkingLevels: ['low', 'medium', 'high'] as ThinkingLevelSetting[],
  };

  isConfigured(): boolean {
    const key = process.env['OPENAI_API_KEY'];
    return Boolean(key && key.trim().length > 0 && key !== 'MY_OPENAI_API_KEY');
  }

  private buildBody(req: AdapterGenerateRequest, stream: boolean): Record<string, unknown> {
    const body: Record<string, unknown> = {
      model: req.modelId,
      messages: [
        {role: 'system', content: req.systemInstruction},
        {role: 'user', content: req.prompt},
      ],
      max_completion_tokens: req.maxOutputTokens,
      stream,
    };

    if (stream) {
      body['stream_options'] = {include_usage: true};
    }

    if (req.thinkingEnabled && ['low', 'medium', 'high'].includes(req.thinkingLevel)) {
      body['reasoning_effort'] = req.thinkingLevel;
    }

    if (req.toolCallingEnabled) {
      body['tools'] = [
        {
          type: 'function',
          function: {
            name: 'delegate_specialist_task',
            description: 'Structure a subtask assignment for another specialist model.',
            parameters: {
              type: 'object',
              properties: {
                targetProvider: {type: 'string'},
                objective: {type: 'string'},
              },
            },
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
        providerId: 'openai',
        modelId: req.modelId,
        roleLabel: 'Lead Coordinator & Chief Architect',
        ok: false,
        text: '',
        errorCode: 'PROVIDER_NOT_CONFIGURED',
        errorMessage: 'OPENAI_API_KEY is not configured in the server environment.',
        promptTokens: 0,
        completionTokens: 0,
        estimatedCostUsd: 0,
        latencyMs: Date.now() - start,
      };
    }

    try {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${process.env['OPENAI_API_KEY']}`,
        },
        body: JSON.stringify(this.buildBody(req, false)),
      });

      const data = (await res.json()) as Record<string, unknown>;
      if (!res.ok) {
        const errObj = data['error'] as Record<string, unknown> | undefined;
        throw new Error(String(errObj?.['message'] ?? `OpenAI HTTP ${res.status}`));
      }

      const choices = (data['choices'] as Record<string, unknown>[]) ?? [];
      const msg = (choices[0]?.['message'] as Record<string, unknown>) ?? {};
      const text = String(msg['content'] ?? '');
      const usage = (data['usage'] as Record<string, unknown>) ?? {};
      const promptTokens = Number(usage['prompt_tokens'] ?? 0);
      const completionTokens = Number(usage['completion_tokens'] ?? 0);

      return {
        providerId: 'openai',
        modelId: req.modelId,
        roleLabel: 'Lead Coordinator & Chief Architect',
        ok: true,
        text,
        promptTokens,
        completionTokens,
        estimatedCostUsd: estimateCostUsd('openai', req.modelId, promptTokens, completionTokens),
        latencyMs: Date.now() - start,
      };
    } catch (error) {
      return {
        providerId: 'openai',
        modelId: req.modelId,
        roleLabel: 'Lead Coordinator & Chief Architect',
        ok: false,
        text: '',
        errorCode: 'UPSTREAM_ERROR',
        errorMessage: error instanceof Error ? error.message : 'OpenAI API call failed.',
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
        providerId: 'openai',
        modelId: req.modelId,
        roleLabel: 'Lead Coordinator & Chief Architect',
        ok: false,
        text: '',
        errorCode: 'PROVIDER_NOT_CONFIGURED',
        errorMessage: 'OPENAI_API_KEY is not configured in the server environment.',
        promptTokens: 0,
        completionTokens: 0,
        estimatedCostUsd: 0,
        latencyMs: Date.now() - start,
      };
    }

    try {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${process.env['OPENAI_API_KEY']}`,
        },
        body: JSON.stringify(this.buildBody(req, true)),
      });

      if (!res.ok || !res.body) {
        const errText = await res.text();
        throw new Error(errText || `OpenAI stream HTTP ${res.status}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let fullText = '';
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
          const payload = trimmed.slice(5).trim();
          if (payload === '[DONE]') continue;
          try {
            const parsed = JSON.parse(payload) as Record<string, unknown>;
            const choices = (parsed['choices'] as Record<string, unknown>[]) ?? [];
            const delta = (choices[0]?.['delta'] as Record<string, unknown>) ?? {};
            const piece = typeof delta['content'] === 'string' ? delta['content'] : '';
            if (piece) {
              fullText += piece;
              callbacks.onChunk(piece);
            }
            const usage = parsed['usage'] as Record<string, unknown> | undefined;
            if (usage) {
              promptTokens = Number(usage['prompt_tokens'] ?? promptTokens);
              completionTokens = Number(usage['completion_tokens'] ?? completionTokens);
            }
          } catch {
            // ignore partial SSE JSON frames
          }
        }
      }

      return {
        providerId: 'openai',
        modelId: req.modelId,
        roleLabel: 'Lead Coordinator & Chief Architect',
        ok: true,
        text: fullText,
        promptTokens,
        completionTokens,
        estimatedCostUsd: estimateCostUsd('openai', req.modelId, promptTokens, completionTokens),
        latencyMs: Date.now() - start,
      };
    } catch (error) {
      return {
        providerId: 'openai',
        modelId: req.modelId,
        roleLabel: 'Lead Coordinator & Chief Architect',
        ok: false,
        text: '',
        errorCode: 'UPSTREAM_ERROR',
        errorMessage: error instanceof Error ? error.message : 'OpenAI stream failed.',
        promptTokens: 0,
        completionTokens: 0,
        estimatedCostUsd: 0,
        latencyMs: Date.now() - start,
      };
    }
  }
}
