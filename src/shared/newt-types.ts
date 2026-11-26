export type ProviderId = 'openai' | 'anthropic' | 'google' | 'deepseek';
export type AuthorId = ProviderId | 'founder';

export type CollaborationMode =
  | 'single'
  | 'parallel'
  | 'debate'
  | 'coordinator'
  | 'coding'
  | 'research';

export type MemoryCategory =
  | 'objective'
  | 'decision'
  | 'code_version'
  | 'contribution'
  | 'documentation'
  | 'test_result'
  | 'task_history';

export type CodeLanguage =
  | 'python'
  | 'javascript'
  | 'typescript'
  | 'java'
  | 'cpp'
  | 'html_css'
  | 'sql';

export type ThinkingLevelSetting = 'minimal' | 'low' | 'medium' | 'high' | 'xhigh';

export type NavTabId =
  | 'home'
  | 'team'
  | 'chat'
  | 'room'
  | 'workspace'
  | 'codelab'
  | 'research'
  | 'models'
  | 'api'
  | 'usage';

export interface ProviderCapabilities {
  streaming: boolean;
  thinking: boolean;
  toolCalling: boolean;
  structuredJson: boolean;
  supportedThinkingLevels: ThinkingLevelSetting[];
}

export interface ProviderConfig {
  id: ProviderId;
  name: string;
  vendor: string;
  roleTitle: string;
  isLeadCoordinator: boolean;
  enabled: boolean;
  configuredOnServer: boolean;
  envVarName: string;
  modelId: string;
  availableModels: string[];
  thinkingEnabled: boolean;
  thinkingLevel: ThinkingLevelSetting;
  streamingEnabled: boolean;
  toolCallingEnabled: boolean;
  maxOutputTokens: number;
  capabilities: ProviderCapabilities;
  sharedMemoryCategories: MemoryCategory[];
}

export interface MemoryEntry {
  id: string;
  projectId: string;
  ownerId: string;
  category: MemoryCategory;
  title: string;
  content: string;
  providerId: AuthorId;
  approvedByFounder: boolean;
  language?: string;
  versionTag?: string;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceProject {
  id: string;
  ownerId: string;
  name: string;
  objective: string;
  activeLeadProvider: ProviderId;
  createdAt: string;
  updatedAt: string;
}

export interface GovernanceSettings {
  spendingLimitUsd: number;
  rateLimitPerMinute: number;
  theme: 'dark' | 'light';
}

export interface UsageRecord {
  id: string;
  providerId: ProviderId;
  modelId: string;
  mode: CollaborationMode | 'code_lab';
  promptTokens: number;
  completionTokens: number;
  estimatedCostUsd: number;
  latencyMs: number;
  status: 'success' | 'error';
  errorMessage?: string;
  createdAt: string;
}

export interface ProviderResponse {
  providerId: ProviderId;
  modelId: string;
  roleLabel: string;
  ok: boolean;
  text: string;
  thinkingSummary?: string;
  errorCode?: string;
  errorMessage?: string;
  promptTokens: number;
  completionTokens: number;
  estimatedCostUsd: number;
  latencyMs: number;
}

export interface ChatMessage {
  id: string;
  sender: AuthorId | 'system';
  senderLabel: string;
  modelId?: string;
  mode: CollaborationMode;
  text: string;
  thinkingSummary?: string;
  errorMessage?: string;
  timestamp: string;
  tokens?: number;
  costUsd?: number;
}

export const BLUEPRINT_LIMITS = {
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  ID_MAX: 128,
  PROJECT_NAME_MAX: 120,
  OBJECTIVE_MAX: 2000,
  MEMORY_TITLE_MAX: 180,
  MEMORY_CONTENT_MAX: 16000,
  MODEL_ID_MAX: 100,
  LANGUAGE_MAX: 32,
  VERSION_TAG_MAX: 32,
  MAX_SPENDING_USD: 100000,
  MAX_RATE_PER_MIN: 600,
} as const;

export const MEMORY_CATEGORY_LABELS: Record<MemoryCategory, string> = {
  objective: 'Project Objectives',
  decision: 'Previous Decisions',
  code_version: 'Code Versions',
  contribution: 'Model Contributions',
  documentation: 'Technical Documentation',
  test_result: 'Testing Results',
  task_history: 'Task History',
};

export const ALL_MEMORY_CATEGORIES: MemoryCategory[] = [
  'objective',
  'decision',
  'code_version',
  'contribution',
  'documentation',
  'test_result',
  'task_history',
];

export const DEFAULT_PROVIDERS: ProviderConfig[] = [
  {
    id: 'openai',
    name: 'ChatGPT (GPT-6)',
    vendor: 'OpenAI',
    roleTitle: 'Lead Coordinator & Chief Architect',
    isLeadCoordinator: true,
    enabled: true,
    configuredOnServer: false,
    envVarName: 'OPENAI_API_KEY',
    modelId: 'gpt-6',
    availableModels: ['gpt-6', 'gpt-5.4', 'o4-mini', 'gpt-4.1'],
    thinkingEnabled: true,
    thinkingLevel: 'high',
    streamingEnabled: true,
    toolCallingEnabled: true,
    maxOutputTokens: 4096,
    capabilities: {
      streaming: true,
      thinking: true,
      toolCalling: true,
      structuredJson: true,
      supportedThinkingLevels: ['low', 'medium', 'high'],
    },
    sharedMemoryCategories: [...ALL_MEMORY_CATEGORIES],
  },
  {
    id: 'anthropic',
    name: 'Claude',
    vendor: 'Anthropic',
    roleTitle: 'Systems Reviewer & Safety Analyst',
    isLeadCoordinator: false,
    enabled: true,
    configuredOnServer: false,
    envVarName: 'ANTHROPIC_API_KEY',
    modelId: 'claude-sonnet-4-5',
    availableModels: ['claude-sonnet-4-5', 'claude-opus-4-5', 'claude-haiku-4-5'],
    thinkingEnabled: true,
    thinkingLevel: 'medium',
    streamingEnabled: true,
    toolCallingEnabled: true,
    maxOutputTokens: 4096,
    capabilities: {
      streaming: true,
      thinking: true,
      toolCalling: true,
      structuredJson: false,
      supportedThinkingLevels: ['low', 'medium', 'high'],
    },
    sharedMemoryCategories: ['objective', 'decision', 'code_version', 'documentation', 'test_result'],
  },
  {
    id: 'google',
    name: 'Gemini',
    vendor: 'Google',
    roleTitle: 'Multimodal & High-Throughput Engineer',
    isLeadCoordinator: false,
    enabled: true,
    configuredOnServer: false,
    envVarName: 'GEMINI_API_KEY',
    modelId: 'gemini-4-hydrogen',
    availableModels: [
      'gemini-4-hydrogen',
      'gemini-3.1-flash-lite',
      'gemini-4-neon',
      'gemini-4-carbon',
      'gemini-4-argon',
    ],
    thinkingEnabled: true,
    thinkingLevel: 'low',
    streamingEnabled: true,
    toolCallingEnabled: false,
    maxOutputTokens: 4096,
    capabilities: {
      streaming: true,
      thinking: true,
      toolCalling: true,
      structuredJson: true,
      supportedThinkingLevels: ['minimal', 'low', 'medium', 'high', 'xhigh'],
    },
    sharedMemoryCategories: [...ALL_MEMORY_CATEGORIES],
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    vendor: 'DeepSeek',
    roleTitle: 'Algorithmic & Formal Verification Specialist',
    isLeadCoordinator: false,
    enabled: true,
    configuredOnServer: false,
    envVarName: 'DEEPSEEK_API_KEY',
    modelId: 'deepseek-reasoner',
    availableModels: ['deepseek-reasoner', 'deepseek-chat'],
    thinkingEnabled: true,
    thinkingLevel: 'high',
    streamingEnabled: true,
    toolCallingEnabled: false,
    maxOutputTokens: 4096,
    capabilities: {
      streaming: true,
      thinking: true,
      toolCalling: false,
      structuredJson: true,
      supportedThinkingLevels: ['medium', 'high'],
    },
    sharedMemoryCategories: ['objective', 'code_version', 'test_result', 'documentation'],
  },
];
