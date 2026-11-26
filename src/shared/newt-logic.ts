import {
  BLUEPRINT_LIMITS,
  CodeLanguage,
  GovernanceSettings,
  MemoryCategory,
  MemoryEntry,
  ProviderId,
} from './newt-types';

const TOKEN_RATES_PER_1M: Record<ProviderId, {input: number; output: number}> = {
  openai: {input: 5.0, output: 15.0},
  anthropic: {input: 3.0, output: 15.0},
  google: {input: 0.35, output: 1.4},
  deepseek: {input: 0.55, output: 2.19},
};

export function estimateCostUsd(
  providerId: ProviderId,
  modelId: string,
  promptTokens: number,
  completionTokens: number,
): number {
  const safePrompt = Math.max(0, Number.isFinite(promptTokens) ? promptTokens : 0);
  const safeCompletion = Math.max(0, Number.isFinite(completionTokens) ? completionTokens : 0);
  const base = TOKEN_RATES_PER_1M[providerId] ?? {input: 1.0, output: 3.0};
  const multiplier = modelId.includes('opus') || modelId.includes('carbon') || modelId.includes('gpt-6') ? 1.5 : 1.0;
  const cost = ((safePrompt * base.input + safeCompletion * base.output) / 1_000_000) * multiplier;
  return Math.round(cost * 1_000_000) / 1_000_000;
}

export function buildContextPrompt(
  userPrompt: string,
  providerId: ProviderId,
  memoryEntries: MemoryEntry[],
  allowedCategories: MemoryCategory[],
): string {
  const allowedSet = new Set(allowedCategories);
  const filtered = memoryEntries.filter((entry) => allowedSet.has(entry.category));

  if (filtered.length === 0) {
    return userPrompt;
  }

  const lines = filtered.slice(0, 14).map((entry) => {
    const status = entry.approvedByFounder ? 'Founder Approved' : 'Draft';
    return `[${entry.category.toUpperCase()} · ${status} · by ${entry.providerId}] ${entry.title}: ${entry.content.slice(0, 800)}`;
  });

  return [
    `Shared Project Memory Context authorized by the Human Founder for ${providerId.toUpperCase()}:`,
    ...lines,
    '',
    'Current Request:',
    userPrompt,
  ].join('\n');
}

export interface LimitCheckResult {
  allowed: boolean;
  reason?: string;
}

export function checkSpendingAndRateLimit(
  governance: GovernanceSettings,
  recentRequestTimestampsMs: number[],
  currentSpendUsd: number,
  nowMs: number = Date.now(),
): LimitCheckResult {
  if (currentSpendUsd >= governance.spendingLimitUsd) {
    return {
      allowed: false,
      reason: `Spending limit reached ($${currentSpendUsd.toFixed(4)} / $${governance.spendingLimitUsd.toFixed(2)}). Increase the limit in API Management to continue.`,
    };
  }

  const oneMinuteAgo = nowMs - 60_000;
  const recentCount = recentRequestTimestampsMs.filter((ts) => ts >= oneMinuteAgo).length;
  if (recentCount >= governance.rateLimitPerMinute) {
    return {
      allowed: false,
      reason: `Rate limit exceeded (${recentCount}/${governance.rateLimitPerMinute} requests in the past minute).`,
    };
  }

  return {allowed: true};
}

export function isValidFirestoreId(id: unknown): id is string {
  return (
    typeof id === 'string' &&
    id.length >= 1 &&
    id.length <= BLUEPRINT_LIMITS.ID_MAX &&
    BLUEPRINT_LIMITS.ID_PATTERN.test(id)
  );
}

export function sanitizeTextForBlueprint(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') {
    return '';
  }
  return value.trim().slice(0, maxLen);
}

export interface BlueprintValidationResult {
  valid: boolean;
  errors: string[];
}

export function validateWorkspaceProjectPayload(
  payload: Record<string, unknown>,
  authenticatedUid: string,
): BlueprintValidationResult {
  const errors: string[] = [];
  const allowedKeys = new Set([
    'ownerId',
    'name',
    'objective',
    'activeLeadProvider',
    'createdAt',
    'updatedAt',
  ]);
  for (const key of Object.keys(payload)) {
    if (!allowedKeys.has(key)) {
      errors.push(`Unexpected shadow field: ${key}`);
    }
  }
  if (!isValidFirestoreId(payload['ownerId']) || payload['ownerId'] !== authenticatedUid) {
    errors.push('ownerId must match authenticated user ID and valid ID pattern');
  }
  const name = payload['name'];
  if (typeof name !== 'string' || name.length < 1 || name.length > BLUEPRINT_LIMITS.PROJECT_NAME_MAX) {
    errors.push('name must be 1..120 characters');
  }
  const objective = payload['objective'];
  if (
    typeof objective !== 'string' ||
    objective.length < 1 ||
    objective.length > BLUEPRINT_LIMITS.OBJECTIVE_MAX
  ) {
    errors.push('objective must be 1..2000 characters');
  }
  const lead = payload['activeLeadProvider'];
  if (!['openai', 'anthropic', 'google', 'deepseek'].includes(String(lead))) {
    errors.push('activeLeadProvider must be a supported provider');
  }
  return {valid: errors.length === 0, errors};
}

export function validateMemoryEntryPayload(
  payload: Record<string, unknown>,
  expectedProjectId: string,
  authenticatedUid: string,
): BlueprintValidationResult {
  const errors: string[] = [];
  const allowedKeys = new Set([
    'projectId',
    'ownerId',
    'category',
    'title',
    'content',
    'providerId',
    'approvedByFounder',
    'language',
    'versionTag',
    'createdAt',
    'updatedAt',
  ]);
  for (const key of Object.keys(payload)) {
    if (!allowedKeys.has(key)) {
      errors.push(`Unexpected shadow field: ${key}`);
    }
  }
  if (!isValidFirestoreId(payload['projectId']) || payload['projectId'] !== expectedProjectId) {
    errors.push('projectId must match parent project');
  }
  if (!isValidFirestoreId(payload['ownerId']) || payload['ownerId'] !== authenticatedUid) {
    errors.push('ownerId must match authenticated user ID');
  }
  const category = payload['category'];
  if (
    ![
      'objective',
      'decision',
      'code_version',
      'contribution',
      'documentation',
      'test_result',
      'task_history',
    ].includes(String(category))
  ) {
    errors.push('invalid memory category');
  }
  const title = payload['title'];
  if (
    typeof title !== 'string' ||
    title.length < 1 ||
    title.length > BLUEPRINT_LIMITS.MEMORY_TITLE_MAX
  ) {
    errors.push('title must be 1..180 characters');
  }
  const content = payload['content'];
  if (
    typeof content !== 'string' ||
    content.length < 1 ||
    content.length > BLUEPRINT_LIMITS.MEMORY_CONTENT_MAX
  ) {
    errors.push('content must be 1..16000 characters');
  }
  if (typeof payload['approvedByFounder'] !== 'boolean') {
    errors.push('approvedByFounder must be boolean');
  }
  return {valid: errors.length === 0, errors};
}

export interface StaticCheckResult {
  language: CodeLanguage;
  passed: boolean;
  warnings: string[];
  lineCount: number;
  byteLength: number;
  sandboxMode: 'browser_worker' | 'browser_iframe' | 'static_analyzer';
  summary: string;
}

export function analyzeCodeForSandbox(language: CodeLanguage, code: string): StaticCheckResult {
  const trimmed = code.trim();
  const lines = code.split(/\r?\n/);
  const warnings: string[] = [];

  if (!trimmed) {
    return {
      language,
      passed: false,
      warnings: ['Source buffer is empty.'],
      lineCount: lines.length,
      byteLength: code.length,
      sandboxMode:
        language === 'javascript' || language === 'typescript'
          ? 'browser_worker'
          : language === 'html_css'
            ? 'browser_iframe'
            : 'static_analyzer',
      summary: 'No code to inspect.',
    };
  }

  // Common bracket/brace balance check for C-like / JS / TS / Java / Python
  if (language !== 'html_css' && language !== 'sql') {
    let parens = 0;
    let braces = 0;
    let brackets = 0;
    for (const ch of code) {
      if (ch === '(') parens++;
      else if (ch === ')') parens--;
      else if (ch === '{') braces++;
      else if (ch === '}') braces--;
      else if (ch === '[') brackets++;
      else if (ch === ']') brackets--;
    }
    if (parens !== 0) warnings.push(`Unbalanced parentheses (delta ${parens}).`);
    if (braces !== 0) warnings.push(`Unbalanced curly braces (delta ${braces}).`);
    if (brackets !== 0) warnings.push(`Unbalanced square brackets (delta ${brackets}).`);
  }

  if (language === 'python') {
    if (/\beval\s*\(|\bexec\s*\(|os\.system\s*\(/.test(code)) {
      warnings.push('Security notice: dynamic execution call detected (blocked on production server; safe static inspection only).');
    }
    if (!/\bdef\b|\bclass\b|\bprint\b|\bimport\b/.test(code)) {
      warnings.push('No function, class, import, or print statement detected.');
    }
  } else if (language === 'sql') {
    if (/drop\s+table|truncate\s+table/i.test(code)) {
      warnings.push('Destructive DDL statement detected (DROP/TRUNCATE).');
    }
    if (!/select|insert|update|delete|create\s+table|with\b/i.test(code)) {
      warnings.push('No recognized SQL statement keyword found.');
    }
  } else if (language === 'java' && !/\bclass\b/.test(code)) {
    warnings.push('Java compilation unit typically declares a class.');
  } else if (language === 'cpp' && !/#include/.test(code)) {
    warnings.push('No #include directive found.');
  }

  const sandboxMode: StaticCheckResult['sandboxMode'] =
    language === 'javascript' || language === 'typescript'
      ? 'browser_worker'
      : language === 'html_css'
        ? 'browser_iframe'
        : 'static_analyzer';

  return {
    language,
    passed: warnings.length === 0,
    warnings,
    lineCount: lines.length,
    byteLength: code.length,
    sandboxMode,
    summary:
      warnings.length === 0
        ? `Static checks passed (${lines.length} lines).`
        : `${warnings.length} diagnostic note(s) flagged before execution.`,
  };
}

export function stripTypeScriptTypesForSandbox(tsCode: string): string {
  return tsCode
    .replace(/:\s*(?:string|number|boolean|unknown|any|void|never|Record<[^>]+>|Array<[^>]+>|[A-Z][A-Za-z0-9_<>[| \]]*)(?=\s*[,)=;{])/g, '')
    .replace(/\binterface\s+[A-Za-z0-9_]+\s*\{[^}]*\}/g, '')
    .replace(/\btype\s+[A-Za-z0-9_]+\s*=\s*[^;]+;/g, '');
}
