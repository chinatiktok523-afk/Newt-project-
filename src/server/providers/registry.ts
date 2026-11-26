import {ProviderId} from '../../shared/newt-types';
import {AnthropicAdapter} from './anthropic.adapter';
import {DeepSeekAdapter} from './deepseek.adapter';
import {GoogleGeminiAdapter} from './google-gemini.adapter';
import {OpenAIAdapter} from './openai.adapter';
import {ProviderAdapter} from './types';

const adapters: Record<ProviderId, ProviderAdapter> = {
  openai: new OpenAIAdapter(),
  anthropic: new AnthropicAdapter(),
  google: new GoogleGeminiAdapter(),
  deepseek: new DeepSeekAdapter(),
};

export function getProviderAdapter(providerId: ProviderId): ProviderAdapter {
  return adapters[providerId];
}

export function getAllProviderAdapters(): ProviderAdapter[] {
  return Object.values(adapters);
}
