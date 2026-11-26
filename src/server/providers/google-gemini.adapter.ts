import {GenerateContentParameters, GoogleGenAI, ThinkingLevel, Type} from '@google/genai';
import {estimateCostUsd} from '../../shared/newt-logic';
import {ProviderResponse, ThinkingLevelSetting} from '../../shared/newt-types';
import {AdapterGenerateRequest, AdapterStreamCallbacks, ProviderAdapter} from './types';

function mapGeminiThinkingLevel(modelId: string, setting: ThinkingLevelSetting): ThinkingLevel | undefined {
  const isGemini4NeonOrHydrogen =
    modelId.includes('gemini-4-hydrogen') || modelId.includes('gemini-4-neon');
  const isGemini4ArgonOrCarbon =
    modelId.includes('gemini-4-argon') || modelId.includes('gemini-4-carbon');
  const isGemini3 = modelId.includes('gemini-3');

  if (!isGemini4NeonOrHydrogen && !isGemini4ArgonOrCarbon && !isGemini3) {
    return undefined;
  }

  switch (setting) {
    case 'minimal':
      return isGemini3 ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW;
    case 'low':
      return ThinkingLevel.LOW;
    case 'medium':
      return ThinkingLevel.MEDIUM;
    case 'high':
      return ThinkingLevel.HIGH;
    case 'xhigh':
      return isGemini4NeonOrHydrogen ? ('XHIGH' as ThinkingLevel) : ThinkingLevel.HIGH;
  }
}

function formatGeminiErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  try {
    const parsed = JSON.parse(raw) as {error?: {message?: string; code?: number; status?: string}};
    const innerMsg = parsed?.error?.message;
    if (typeof innerMsg === 'string') {
      try {
        const innerParsed = JSON.parse(innerMsg) as {error?: {message?: string; code?: number}};
        if (innerParsed?.error?.message) {
          return `${innerParsed.error.code ?? parsed.error?.code ?? 'API'} · ${innerParsed.error.message}`;
        }
      } catch {
        return innerMsg;
      }
    }
  } catch {
    // plain error message
  }
  return raw;
}

function isTransientError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('429');
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

export class GoogleGeminiAdapter implements ProviderAdapter {
  readonly id = 'google' as const;
  readonly name = 'Gemini';
  readonly envVarName = 'GEMINI_API_KEY';
  readonly capabilities = {
    streaming: true,
    thinking: true,
    toolCalling: true,
    structuredJson: true,
    supportedThinkingLevels: ['minimal', 'low', 'medium', 'high', 'xhigh'] as ThinkingLevelSetting[],
  };

  isConfigured(): boolean {
    const key = process.env['GEMINI_API_KEY'];
    return Boolean(key && key.trim().length > 0 && key !== 'MY_GEMINI_API_KEY');
  }

  private createClient(): GoogleGenAI {
    return new GoogleGenAI({
      apiKey: process.env['GEMINI_API_KEY'],
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }

  private buildParams(req: AdapterGenerateRequest): GenerateContentParameters {
    const config: GenerateContentParameters['config'] = {
      systemInstruction: req.systemInstruction,
    };

    if (req.thinkingEnabled) {
      const level = mapGeminiThinkingLevel(req.modelId, req.thinkingLevel);
      if (level) {
        config.thinkingConfig = {thinkingLevel: level};
      }
    }

    if (req.toolCallingEnabled) {
      config.tools = [
        {
          functionDeclarations: [
            {
              name: 'inspect_project_constraints',
              description: 'Inspect PROJECT NEWT architectural constraints and target language runtime.',
              parameters: {
                type: Type.OBJECT,
                properties: {
                  scope: {type: Type.STRING, description: 'Constraint scope to inspect.'},
                },
              },
            },
          ],
        },
      ];
    }

    return {
      model: req.modelId,
      contents: req.prompt,
      config,
    };
  }

  async generate(req: AdapterGenerateRequest): Promise<ProviderResponse> {
    const start = Date.now();
    if (!this.isConfigured()) {
      return {
        providerId: 'google',
        modelId: req.modelId,
        roleLabel: 'Multimodal & High-Throughput Engineer',
        ok: false,
        text: '',
        errorCode: 'PROVIDER_NOT_CONFIGURED',
        errorMessage: 'GEMINI_API_KEY is not configured on the server.',
        promptTokens: 0,
        completionTokens: 0,
        estimatedCostUsd: 0,
        latencyMs: Date.now() - start,
      };
    }

    let lastError: unknown = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const ai = this.createClient();
        const response = await ai.models.generateContent(this.buildParams(req));
        const promptTokens = response.usageMetadata?.promptTokenCount ?? 0;
        const completionTokens = response.usageMetadata?.candidatesTokenCount ?? 0;
        const text = response.text ?? '';
        return {
          providerId: 'google',
          modelId: req.modelId,
          roleLabel: 'Multimodal & High-Throughput Engineer',
          ok: true,
          text,
          promptTokens,
          completionTokens,
          estimatedCostUsd: estimateCostUsd('google', req.modelId, promptTokens, completionTokens),
          latencyMs: Date.now() - start,
        };
      } catch (error) {
        lastError = error;
        if (attempt < 1 && isTransientError(error)) {
          await sleep(500);
          continue;
        }
        break;
      }
    }

    return {
      providerId: 'google',
      modelId: req.modelId,
      roleLabel: 'Multimodal & High-Throughput Engineer',
      ok: false,
      text: '',
      errorCode: 'UPSTREAM_ERROR',
      errorMessage: formatGeminiErrorMessage(lastError),
      promptTokens: 0,
      completionTokens: 0,
      estimatedCostUsd: 0,
      latencyMs: Date.now() - start,
    };
  }

  async stream(req: AdapterGenerateRequest, callbacks: AdapterStreamCallbacks): Promise<ProviderResponse> {
    const start = Date.now();
    if (!this.isConfigured()) {
      return {
        providerId: 'google',
        modelId: req.modelId,
        roleLabel: 'Multimodal & High-Throughput Engineer',
        ok: false,
        text: '',
        errorCode: 'PROVIDER_NOT_CONFIGURED',
        errorMessage: 'GEMINI_API_KEY is not configured on the server.',
        promptTokens: 0,
        completionTokens: 0,
        estimatedCostUsd: 0,
        latencyMs: Date.now() - start,
      };
    }

    let lastError: unknown = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      let fullText = '';
      try {
        const ai = this.createClient();
        const streamResp = await ai.models.generateContentStream(this.buildParams(req));
        let promptTokens = 0;
        let completionTokens = 0;

        for await (const chunk of streamResp) {
          const piece = chunk.text ?? '';
          if (piece) {
            fullText += piece;
            callbacks.onChunk(piece);
          }
          if (chunk.usageMetadata) {
            promptTokens = chunk.usageMetadata.promptTokenCount ?? promptTokens;
            completionTokens = chunk.usageMetadata.candidatesTokenCount ?? completionTokens;
          }
        }

        return {
          providerId: 'google',
          modelId: req.modelId,
          roleLabel: 'Multimodal & High-Throughput Engineer',
          ok: true,
          text: fullText,
          promptTokens,
          completionTokens,
          estimatedCostUsd: estimateCostUsd('google', req.modelId, promptTokens, completionTokens),
          latencyMs: Date.now() - start,
        };
      } catch (error) {
        lastError = error;
        if (attempt < 1 && !fullText && isTransientError(error)) {
          await sleep(500);
          continue;
        }
        break;
      }
    }

    return {
      providerId: 'google',
      modelId: req.modelId,
      roleLabel: 'Multimodal & High-Throughput Engineer',
      ok: false,
      text: '',
      errorCode: 'UPSTREAM_ERROR',
      errorMessage: formatGeminiErrorMessage(lastError),
      promptTokens: 0,
      completionTokens: 0,
      estimatedCostUsd: 0,
      latencyMs: Date.now() - start,
    };
  }
}
