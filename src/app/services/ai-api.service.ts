import {Injectable, inject} from '@angular/core';
import {
  CodeLanguage,
  CollaborationMode,
  GovernanceSettings,
  ProviderCapabilities,
  ProviderConfig,
  ProviderId,
  ProviderResponse,
  ThinkingLevelSetting,
} from '../../shared/newt-types';
import {StaticCheckResult} from '../../shared/newt-logic';
import {FirebaseService} from './firebase.service';

export interface ServerProviderStatusResponse {
  authenticated: boolean;
  uid: string | null;
  providers: {
    id: ProviderId;
    name: string;
    envVarName: string;
    configuredOnServer: boolean;
    enabled: boolean;
    capabilities: ProviderCapabilities;
  }[];
  governance: GovernanceSettings;
  spentUsd: number;
}

export interface OrchestrationStageDto {
  stageName: string;
  responses: ProviderResponse[];
}

export interface OrchestrationResultDto {
  mode: CollaborationMode;
  stages: OrchestrationStageDto[];
  finalSynthesis: ProviderResponse | null;
}

@Injectable({providedIn: 'root'})
export class AiApiService {
  private readonly firebase = inject(FirebaseService);

  private async authHeaders(): Promise<Record<string, string>> {
    const headers: Record<string, string> = {'Content-Type': 'application/json'};
    const token = await this.firebase.getIdToken();
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    return headers;
  }

  async getProviderStatus(): Promise<ServerProviderStatusResponse> {
    const res = await fetch('/api/providers/status', {
      headers: await this.authHeaders(),
    });
    if (!res.ok) {
      throw new Error(`Status check failed (${res.status})`);
    }
    return (await res.json()) as ServerProviderStatusResponse;
  }

  async updateGovernance(
    updates: Partial<GovernanceSettings> & {enabledProviders?: Partial<Record<ProviderId, boolean>>},
  ): Promise<{governance: GovernanceSettings; enabledProviders: Record<ProviderId, boolean>; spentUsd: number}> {
    const res = await fetch('/api/governance', {
      method: 'POST',
      headers: await this.authHeaders(),
      body: JSON.stringify(updates),
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as {error?: string};
      throw new Error(err.error ?? `Governance update failed (${res.status})`);
    }
    return (await res.json()) as {
      governance: GovernanceSettings;
      enabledProviders: Record<ProviderId, boolean>;
      spentUsd: number;
    };
  }

  async testProvider(providerId: ProviderId, modelId: string): Promise<ProviderResponse> {
    const res = await fetch('/api/providers/test', {
      method: 'POST',
      headers: await this.authHeaders(),
      body: JSON.stringify({providerId, modelId}),
    });
    const data = (await res.json()) as ProviderResponse & {error?: string};
    if (!res.ok && !data.providerId) {
      throw new Error(data.error ?? `Provider test failed (${res.status})`);
    }
    return data;
  }

  async generateSingle(params: {
    provider: ProviderConfig;
    prompt: string;
    systemInstruction: string;
  }): Promise<ProviderResponse> {
    const res = await fetch('/api/ai/generate', {
      method: 'POST',
      headers: await this.authHeaders(),
      body: JSON.stringify({
        providerId: params.provider.id,
        modelId: params.provider.modelId,
        prompt: params.prompt,
        systemInstruction: params.systemInstruction,
        thinkingEnabled: params.provider.thinkingEnabled,
        thinkingLevel: params.provider.thinkingLevel,
        toolCallingEnabled: params.provider.toolCallingEnabled,
        maxOutputTokens: params.provider.maxOutputTokens,
      }),
    });
    const data = (await res.json()) as ProviderResponse & {error?: string};
    if (!res.ok && !data.providerId) {
      throw new Error(data.error ?? `Request failed (${res.status})`);
    }
    return data;
  }

  async streamSingle(
    params: {
      provider: ProviderConfig;
      prompt: string;
      systemInstruction: string;
    },
    onDelta: (chunk: string) => void,
    onThinking?: (chunk: string) => void,
  ): Promise<ProviderResponse> {
    const res = await fetch('/api/ai/stream', {
      method: 'POST',
      headers: await this.authHeaders(),
      body: JSON.stringify({
        providerId: params.provider.id,
        modelId: params.provider.modelId,
        prompt: params.prompt,
        systemInstruction: params.systemInstruction,
        thinkingEnabled: params.provider.thinkingEnabled,
        thinkingLevel: params.provider.thinkingLevel,
        toolCallingEnabled: params.provider.toolCallingEnabled,
        maxOutputTokens: params.provider.maxOutputTokens,
      }),
    });

    if (!res.ok || !res.body) {
      const err = (await res.json().catch(() => ({}))) as {error?: string};
      throw new Error(err.error ?? `Streaming failed (${res.status})`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let finalResult: ProviderResponse | null = null;
    let currentEvent = 'message';

    const processLines = (lines: string[]): void => {
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) {
          currentEvent = 'message';
          continue;
        }
        if (trimmed.startsWith(':')) {
          continue;
        }
        if (trimmed.startsWith('event:')) {
          currentEvent = trimmed.slice(6).trim();
        } else if (trimmed.startsWith('data:')) {
          const raw = trimmed.slice(5).trim();
          try {
            const parsed = JSON.parse(raw) as Record<string, unknown>;
            if (currentEvent === 'delta' && typeof parsed['text'] === 'string') {
              onDelta(parsed['text']);
            } else if (currentEvent === 'thinking' && typeof parsed['text'] === 'string') {
              onThinking?.(parsed['text']);
            } else if (currentEvent === 'done') {
              finalResult = parsed as unknown as ProviderResponse;
            }
          } catch {
            // ignore incomplete SSE JSON
          }
        }
      }
    };

    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, {stream: true});
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      processLines(lines);
    }

    buffer += decoder.decode();
    if (buffer.trim()) {
      processLines(buffer.split('\n'));
    }

    if (!finalResult) {
      throw new Error('Stream ended without final response payload.');
    }
    return finalResult;
  }

  async runParallel(params: {
    prompt: string;
    participants: ProviderConfig[];
    contextByProvider: Partial<Record<ProviderId, string>>;
  }): Promise<ProviderResponse[]> {
    const res = await fetch('/api/ai/parallel', {
      method: 'POST',
      headers: await this.authHeaders(),
      body: JSON.stringify({
        prompt: params.prompt,
        contextByProvider: params.contextByProvider,
        participants: params.participants.map((p) => ({
          providerId: p.id,
          modelId: p.modelId,
          thinkingEnabled: p.thinkingEnabled,
          thinkingLevel: p.thinkingLevel as ThinkingLevelSetting,
          toolCallingEnabled: p.toolCallingEnabled,
          maxOutputTokens: p.maxOutputTokens,
          enabled: p.enabled,
        })),
      }),
    });
    const data = (await res.json()) as {responses?: ProviderResponse[]; error?: string};
    if (!res.ok) {
      throw new Error(data.error ?? `Parallel run failed (${res.status})`);
    }
    return data.responses ?? [];
  }

  async runOrchestration(params: {
    mode: Exclude<CollaborationMode, 'single' | 'parallel'>;
    prompt: string;
    leadProviderId: ProviderId;
    participants: ProviderConfig[];
    contextByProvider: Partial<Record<ProviderId, string>>;
  }): Promise<OrchestrationResultDto> {
    const res = await fetch('/api/ai/orchestrate', {
      method: 'POST',
      headers: await this.authHeaders(),
      body: JSON.stringify({
        mode: params.mode,
        prompt: params.prompt,
        leadProviderId: params.leadProviderId,
        contextByProvider: params.contextByProvider,
        participants: params.participants.map((p) => ({
          providerId: p.id,
          modelId: p.modelId,
          thinkingEnabled: p.thinkingEnabled,
          thinkingLevel: p.thinkingLevel as ThinkingLevelSetting,
          toolCallingEnabled: p.toolCallingEnabled,
          maxOutputTokens: p.maxOutputTokens,
          enabled: p.enabled,
        })),
      }),
    });
    const data = (await res.json()) as OrchestrationResultDto & {error?: string};
    if (!res.ok) {
      throw new Error(data.error ?? `Orchestration failed (${res.status})`);
    }
    return data;
  }

  async evaluateSandboxStatic(language: CodeLanguage, code: string): Promise<StaticCheckResult> {
    const res = await fetch('/api/sandbox/evaluate', {
      method: 'POST',
      headers: await this.authHeaders(),
      body: JSON.stringify({language, code}),
    });
    if (!res.ok) {
      throw new Error(`Sandbox static analysis failed (${res.status})`);
    }
    return (await res.json()) as StaticCheckResult;
  }
}
