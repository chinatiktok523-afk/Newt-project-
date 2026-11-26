import {estimateCostUsd} from '../../shared/newt-logic';
import {ProviderResponse, ThinkingLevelSetting} from '../../shared/newt-types';
import {AdapterGenerateRequest, AdapterStreamCallbacks, ProviderAdapter} from './types';

export class DeepSeekAdapter implements ProviderAdapter {
  readonly id = 'deepseek' as const;
  readonly name = 'DeepSeek';
  readonly envVarName = 'DEEPSEEK_API_KEY';
  readonly capabilities = {
    streaming: true,
    thinking: true,
    toolCalling: false,
    structuredJson: true,
    supportedThinkingLevels: ['medium', 'high'] as ThinkingLevelSetting[],
  };

  isConfigured(): boolean {
    const key = process.env['DEEPSEEK_API_KEY'];
    return Boolean(key && key.trim().length > 0 && key !== 'MY_DEEPSEEK_API_KEY');
  }

  private buildBody(req: AdapterGenerateRequest, stream: boolean): Record<string, unknown> {
    return {
      model: req.modelId,
      messages: [
        {role: 'system', content: req.systemInstruction},
        {role: 'user', content: req.prompt},
      ],
      max_tokens: req.maxOutputTokens,
      stream,
    };
  }

  async generate(req: AdapterGenerateRequest): Promise<ProviderResponse> {
    const start = Date.now();
    if (!this.isConfigured()) {
      return {
        providerId: 'deepseek',
        modelId: req.modelId,
        roleLabel: 'Algorithmic & Formal Verification Specialist',
        ok: false,
        text: '',
        errorCode: 'PROVIDER_NOT_CONFIGURED',
        errorMessage: 'DEEPSEEK_API_KEY is not configured in the server environment.',
        promptTokens: 0,
        completionTokens: 0,
        estimatedCostUsd: 0,
        latencyMs: Date.now() - start,
      };
    }

    try {
      const res = await fetch('https://api.deepseek.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${process.env['DEEPSEEK_API_KEY']}`,
        },
        body: JSON.stringify(this.buildBody(req, false)),
      });

      const data = (await res.json()) as Record<string, unknown>;
      if (!res.ok) {
        const errObj = data['error'] as Record<string, unknown> | undefined;
        throw new Error(String(errObj?.['message'] ?? `DeepSeek HTTP ${res.status}`));
      }

      const choices = (data['choices'] as Record<string, unknown>[]) ?? [];
      const msg = (choices[0]?.['message'] as Record<string, unknown>) ?? {};
      const text = String(msg['content'] ?? '');
      const reasoning = typeof msg['reasoning_content'] === 'string' ? msg['reasoning_content'] : '';
      const usage = (data['usage'] as Record<string, unknown>) ?? {};
      const promptTokens = Number(usage['prompt_tokens'] ?? 0);
      const completionTokens = Number(usage['completion_tokens'] ?? 0);

      return {
        providerId: 'deepseek',
        modelId: req.modelId,
        roleLabel: 'Algorithmic & Formal Verification Specialist',
        ok: true,
        text,
        thinkingSummary: reasoning || undefined,
        promptTokens,
        completionTokens,
        estimatedCostUsd: estimateCostUsd('deepseek', req.modelId, promptTokens, completionTokens),
        latencyMs: Date.now() - start,
      };
    } catch (error) {
      return {
        providerId: 'deepseek',
        modelId: req.modelId,
        roleLabel: 'Algorithmic & Formal Verification Specialist',
        ok: false,
        text: '',
        errorCode: 'UPSTREAM_ERROR',
        errorMessage: error instanceof Error ? error.message : 'DeepSeek API call failed.',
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
        providerId: 'deepseek',
        modelId: req.modelId,
        roleLabel: 'Algorithmic & Formal Verification Specialist',
        ok: false,
        text: '',
        errorCode: 'PROVIDER_NOT_CONFIGURED',
        errorMessage: 'DEEPSEEK_API_KEY is not configured in the server environment.',
        promptTokens: 0,
        completionTokens: 0,
        estimatedCostUsd: 0,
        latencyMs: Date.now() - start,
      };
    }

    try {
      const res = await fetch('https://api.deepseek.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${process.env['DEEPSEEK_API_KEY']}`,
        },
        body: JSON.stringify(this.buildBody(req, true)),
      });

      if (!res.ok || !res.body) {
        const errText = await res.text();
        throw new Error(errText || `DeepSeek stream HTTP ${res.status}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let fullText = '';
      let reasoningText = '';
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
            const rPiece =
              typeof delta['reasoning_content'] === 'string' ? delta['reasoning_content'] : '';
            if (rPiece) {
              reasoningText += rPiece;
              callbacks.onThinking?.(rPiece);
            }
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
            // ignore partial SSE JSON
          }
        }
      }

      return {
        providerId: 'deepseek',
        modelId: req.modelId,
        roleLabel: 'Algorithmic & Formal Verification Specialist',
        ok: true,
        text: fullText,
        thinkingSummary: reasoningText.trim() || undefined,
        promptTokens,
        completionTokens,
        estimatedCostUsd: estimateCostUsd('deepseek', req.modelId, promptTokens, completionTokens),
        latencyMs: Date.now() - start,
      };
    } catch (error) {
      return {
        providerId: 'deepseek',
        modelId: req.modelId,
        roleLabel: 'Algorithmic & Formal Verification Specialist',
        ok: false,
        text: '',
        errorCode: 'UPSTREAM_ERROR',
        errorMessage: error instanceof Error ? error.message : 'DeepSeek stream failed.',
        promptTokens: 0,
        completionTokens: 0,
        estimatedCostUsd: 0,
        latencyMs: Date.now() - start,
      };
    }
  }
}
