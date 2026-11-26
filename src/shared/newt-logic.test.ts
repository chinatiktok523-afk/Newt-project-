import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeCodeForSandbox,
  buildContextPrompt,
  checkSpendingAndRateLimit,
  estimateCostUsd,
  stripTypeScriptTypesForSandbox,
} from './newt-logic';
import {MemoryEntry} from './newt-types';

test('estimateCostUsd calculates non-negative cost with model multiplier', () => {
  const flashCost = estimateCostUsd('google', 'gemini-4-hydrogen', 1000, 1000);
  const gpt6Cost = estimateCostUsd('openai', 'gpt-6', 1000, 1000);
  assert.ok(flashCost > 0);
  assert.ok(gpt6Cost > flashCost);
  assert.equal(estimateCostUsd('google', 'gemini-4-hydrogen', -50, 0), 0);
});

test('buildContextPrompt includes only founder-authorized memory categories per provider', () => {
  const entries: MemoryEntry[] = [
    {
      id: 'm1',
      projectId: 'p1',
      ownerId: 'u1',
      category: 'objective',
      title: 'Core Goal',
      content: 'Build distributed telemetry gateway.',
      providerId: 'founder',
      approvedByFounder: true,
      createdAt: '2026-11-26T00:00:00Z',
      updatedAt: '2026-11-26T00:00:00Z',
    },
    {
      id: 'm2',
      projectId: 'p1',
      ownerId: 'u1',
      category: 'code_version',
      title: 'Secret Draft Kernel',
      content: 'INTERNAL_UNSHARED_KERNEL_CODE',
      providerId: 'google',
      approvedByFounder: false,
      createdAt: '2026-11-26T00:00:00Z',
      updatedAt: '2026-11-26T00:00:00Z',
    },
  ];

  const promptForAnthropic = buildContextPrompt('Review architecture', 'anthropic', entries, ['objective']);
  assert.match(promptForAnthropic, /Core Goal/);
  assert.doesNotMatch(promptForAnthropic, /INTERNAL_UNSHARED_KERNEL_CODE/);
});

test('checkSpendingAndRateLimit enforces spending caps and 60s sliding window', () => {
  const gov = {spendingLimitUsd: 5.0, rateLimitPerMinute: 3, theme: 'dark' as const};
  const now = 1_000_000;

  assert.equal(checkSpendingAndRateLimit(gov, [now - 10_000, now - 5_000], 1.2, now).allowed, true);
  assert.equal(checkSpendingAndRateLimit(gov, [now - 10_000, now - 5_000, now - 1_000], 1.2, now).allowed, false);
  assert.equal(checkSpendingAndRateLimit(gov, [], 5.0, now).allowed, false);
});

test('analyzeCodeForSandbox catches unbalanced delimiters and destructive SQL', () => {
  const badJs = analyzeCodeForSandbox('javascript', 'function test( { return 1; }');
  assert.equal(badJs.passed, false);
  assert.ok(badJs.warnings.some((w) => w.includes('parentheses')));

  const badSql = analyzeCodeForSandbox('sql', 'DROP TABLE users;');
  assert.equal(badSql.passed, false);
  assert.ok(badSql.warnings.some((w) => w.includes('Destructive DDL')));

  const goodPy = analyzeCodeForSandbox('python', 'def solve(x):\n    return x * 2\nprint(solve(21))');
  assert.equal(goodPy.passed, true);
});

test('stripTypeScriptTypesForSandbox prepares simple TS for worker execution', () => {
  const stripped = stripTypeScriptTypesForSandbox('const count: number = 42; console.log(count);');
  assert.match(stripped, /const count\s*=\s*42/);
});
