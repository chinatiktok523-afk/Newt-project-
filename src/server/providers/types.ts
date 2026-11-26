import {
  ProviderCapabilities,
  ProviderId,
  ProviderResponse,
  ThinkingLevelSetting,
} from '../../shared/newt-types';

export interface AdapterGenerateRequest {
  modelId: string;
  prompt: string;
  systemInstruction: string;
  thinkingEnabled: boolean;
  thinkingLevel: ThinkingLevelSetting;
  toolCallingEnabled: boolean;
  maxOutputTokens: number;
}

export interface AdapterStreamCallbacks {
  onChunk: (deltaText: string) => void;
  onThinking?: (deltaThinking: string) => void;
}

export interface ProviderAdapter {
  readonly id: ProviderId;
  readonly name: string;
  readonly envVarName: string;
  readonly capabilities: ProviderCapabilities;
  isConfigured(): boolean;
  generate(req: AdapterGenerateRequest): Promise<ProviderResponse>;
  stream(req: AdapterGenerateRequest, callbacks: AdapterStreamCallbacks): Promise<ProviderResponse>;
}
