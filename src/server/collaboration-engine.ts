import {
  CollaborationMode,
  ProviderId,
  ProviderResponse,
  ThinkingLevelSetting,
} from '../shared/newt-types';
import {getProviderAdapter} from './providers/registry';

export interface ProviderRuntimeSetting {
  providerId: ProviderId;
  modelId: string;
  thinkingEnabled: boolean;
  thinkingLevel: ThinkingLevelSetting;
  toolCallingEnabled: boolean;
  maxOutputTokens: number;
  enabled: boolean;
}

export interface OrchestrationRequest {
  mode: Exclude<CollaborationMode, 'single' | 'parallel'>;
  prompt: string;
  leadProviderId: ProviderId;
  participants: ProviderRuntimeSetting[];
  contextByProvider: Partial<Record<ProviderId, string>>;
}

export interface OrchestrationStage {
  stageName: string;
  responses: ProviderResponse[];
}

export interface OrchestrationResult {
  mode: CollaborationMode;
  stages: OrchestrationStage[];
  finalSynthesis: ProviderResponse | null;
}

function buildDisabledResponse(setting: ProviderRuntimeSetting, roleLabel: string): ProviderResponse {
  return {
    providerId: setting.providerId,
    modelId: setting.modelId,
    roleLabel,
    ok: false,
    text: '',
    errorCode: 'PROVIDER_DISABLED',
    errorMessage: `${setting.providerId} is currently disabled by the founder.`,
    promptTokens: 0,
    completionTokens: 0,
    estimatedCostUsd: 0,
    latencyMs: 0,
  };
}

async function invokeModel(
  setting: ProviderRuntimeSetting,
  prompt: string,
  systemInstruction: string,
  roleLabel: string,
): Promise<ProviderResponse> {
  if (!setting.enabled) {
    return buildDisabledResponse(setting, roleLabel);
  }
  const adapter = getProviderAdapter(setting.providerId);
  const res = await adapter.generate({
    modelId: setting.modelId,
    prompt,
    systemInstruction,
    thinkingEnabled: setting.thinkingEnabled,
    thinkingLevel: setting.thinkingLevel,
    toolCallingEnabled: setting.toolCallingEnabled,
    maxOutputTokens: setting.maxOutputTokens,
  });
  return {...res, roleLabel};
}

export async function runMultiAiOrchestration(
  req: OrchestrationRequest,
): Promise<OrchestrationResult> {
  const active = req.participants.filter((p) => p.enabled);
  const lead =
    active.find((p) => p.providerId === req.leadProviderId) ??
    active.find((p) => p.providerId === 'openai') ??
    active[0];

  if (!lead) {
    return {mode: req.mode, stages: [], finalSynthesis: null};
  }

  if (req.mode === 'debate') {
    const proposals = await Promise.all(
      active.map((p) =>
        invokeModel(
          p,
          req.contextByProvider[p.providerId] || req.prompt,
          'You are participating in PROJECT NEWT Debate Mode. Propose a concrete, evidence-backed technical solution.',
          'Independent Proposal',
        ),
      ),
    );

    const successfulProposals = proposals
      .filter((r) => r.ok)
      .map((r) => `### ${r.providerId.toUpperCase()} (${r.modelId})\n${r.text}`)
      .join('\n\n');

    const critiques = successfulProposals
      ? await Promise.all(
          active.map((p) =>
            invokeModel(
              p,
              `Evaluate these competing proposals for "${req.prompt}". Identify concrete weaknesses, edge cases, and improvements:\n\n${successfulProposals}`,
              'You are an adversarial peer reviewer in PROJECT NEWT Debate Mode. Be concise and evidence-based.',
              'Peer Critique',
            ),
          ),
        )
      : [];

    const synthPrompt = [
      `Human Founder Question: ${req.prompt}`,
      '',
      'Proposals:',
      successfulProposals || '(No proposals succeeded)',
      '',
      'Critiques:',
      critiques
        .filter((c) => c.ok)
        .map((c) => `### Critique by ${c.providerId.toUpperCase()}\n${c.text}`)
        .join('\n\n') || '(No critiques)',
      '',
      'As Lead Coordinator, resolve disagreements using evidence and deliver a consolidated recommendation for the Human Founder.',
    ].join('\n');

    const finalSynthesis = await invokeModel(
      lead,
      synthPrompt,
      'You are the Lead Coordinator for PROJECT NEWT. Resolve technical disagreements through evidence and state open trade-offs clearly.',
      'Lead Coordinator Consolidation',
    );

    return {
      mode: 'debate',
      stages: [
        {stageName: 'Round 1 · Independent Proposals', responses: proposals},
        {stageName: 'Round 2 · Cross-Model Critiques', responses: critiques},
      ],
      finalSynthesis,
    };
  }

  if (req.mode === 'coordinator') {
    const planResp = await invokeModel(
      lead,
      `Create a clear architectural coordination plan for this objective and define specific subtasks for specialist AI models (Systems Review, High-Throughput Implementation, Algorithmic Verification):\n\n${req.contextByProvider[lead.providerId] || req.prompt}`,
      'You are ChatGPT (GPT-6), Lead Coordinator of PROJECT NEWT. Plan architecture and distribute concrete tasks.',
      'Coordinator Plan & Delegation',
    );

    const specialists = active.filter((p) => p.providerId !== lead.providerId);
    const delegated = await Promise.all(
      specialists.map((s) =>
        invokeModel(
          s,
          `Coordinator Plan:\n${planResp.ok ? planResp.text : req.prompt}\n\nExecute your assigned specialist contribution for:\n${req.contextByProvider[s.providerId] || req.prompt}`,
          `You are a specialist AI collaborator (${s.providerId.toUpperCase()}) executing a delegated task under PROJECT NEWT.`,
          'Delegated Specialist Execution',
        ),
      ),
    );

    const integrationPrompt = [
      `Original Objective: ${req.prompt}`,
      `Initial Plan:\n${planResp.ok ? planResp.text : '(Plan unavailable)'}`,
      '',
      'Specialist Contributions:',
      delegated
        .map((d) =>
          d.ok
            ? `### ${d.providerId.toUpperCase()} (${d.modelId})\n${d.text}`
            : `### ${d.providerId.toUpperCase()} (${d.modelId}) — Unavailable: ${d.errorMessage}`,
        )
        .join('\n\n'),
      '',
      'Review all specialist outputs, integrate the best engineering parts, flag any unavailable providers honestly, and produce the final consolidated brief for the Human Founder.',
    ].join('\n');

    const finalSynthesis = await invokeModel(
      lead,
      integrationPrompt,
      'You are the Lead Coordinator consolidating multi-AI outputs for final approval by the Human Founder.',
      'Final Consolidated Integration',
    );

    return {
      mode: 'coordinator',
      stages: [
        {stageName: 'Stage 1 · Lead Architecture & Task Delegation', responses: [planResp]},
        {stageName: 'Stage 2 · Specialist Contributions', responses: delegated},
      ],
      finalSynthesis,
    };
  }

  if (req.mode === 'coding') {
    const author = active.find((p) => p.providerId === 'google') ?? active[0];
    const reviewer = active.find((p) => p.providerId === 'anthropic') ?? active[Math.min(1, active.length - 1)];
    const tester = active.find((p) => p.providerId === 'deepseek') ?? active[active.length - 1];

    const authored = await invokeModel(
      author,
      req.contextByProvider[author.providerId] || req.prompt,
      'You are the Implementation Engineer in PROJECT NEWT Coding Mode. Write clean, production-grade code with brief design notes.',
      'Author · Implementation',
    );

    const reviewed = await invokeModel(
      reviewer,
      `Review this implementation for correctness, edge cases, security, and maintainability:\n\nTask: ${req.prompt}\n\nCode:\n${authored.ok ? authored.text : authored.errorMessage}`,
      'You are the Code Reviewer in PROJECT NEWT Coding Mode. Identify concrete bugs, security gaps, and fixes.',
      'Reviewer · Security & Architecture Audit',
    );

    const tested = await invokeModel(
      tester,
      `Write comprehensive unit and edge-case tests for this task and implementation:\n\nTask: ${req.prompt}\n\nImplementation:\n${authored.ok ? authored.text : ''}\n\nReview Notes:\n${reviewed.ok ? reviewed.text : ''}`,
      'You are the Verification & Test Engineer in PROJECT NEWT Coding Mode. Produce deterministic test cases.',
      'Test Engineer · Verification Suite',
    );

    const finalSynthesis = await invokeModel(
      lead,
      `Consolidate the final production implementation, incorporating review fixes and test coverage for:\n${req.prompt}\n\nAuthor:\n${authored.text}\n\nReviewer:\n${reviewed.text}\n\nTests:\n${tested.text}`,
      'You are the Lead Coordinator finalizing an integrated code package for the Human Founder.',
      'Coordinator · Integrated Release',
    );

    return {
      mode: 'coding',
      stages: [
        {stageName: 'Stage 1 · Code Authoring', responses: [authored]},
        {stageName: 'Stage 2 · Independent Code Review', responses: [reviewed]},
        {stageName: 'Stage 3 · Test Suite Generation', responses: [tested]},
      ],
      finalSynthesis,
    };
  }

  // Mode F: Research Mode
  const investigations = await Promise.all(
    active.map((p) =>
      invokeModel(
        p,
        req.contextByProvider[p.providerId] || req.prompt,
        'You are conducting independent technical research in PROJECT NEWT Research Mode. Clearly separate verified facts, assumptions, and claims requiring primary-source verification.',
        'Independent Investigation',
      ),
    ),
  );

  const verificationPrompt = [
    `Research Question: ${req.prompt}`,
    '',
    'Independent Findings:',
    investigations
      .filter((i) => i.ok)
      .map((i) => `### ${i.providerId.toUpperCase()} (${i.modelId})\n${i.text}`)
      .join('\n\n') || '(No successful findings)',
    '',
    'Cross-verify claims across models, highlight points of consensus vs conflict, flag any unverified assertions, and produce a verified research synthesis.',
  ].join('\n');

  const finalSynthesis = await invokeModel(
    lead,
    verificationPrompt,
    'You are the Research Verification Lead. Synthesize verified findings with explicit confidence and verification notes.',
    'Cross-Verification & Synthesis',
  );

  return {
    mode: 'research',
    stages: [{stageName: 'Stage 1 · Independent Research Findings', responses: investigations}],
    finalSynthesis,
  };
}
