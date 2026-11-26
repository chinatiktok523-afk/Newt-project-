import {isPlatformBrowser} from '@angular/common';
import {DestroyRef, Injectable, PLATFORM_ID, computed, effect, inject, signal} from '@angular/core';
import {Unsubscribe} from 'firebase/firestore';
import {buildContextPrompt} from '../../shared/newt-logic';
import {
  ALL_MEMORY_CATEGORIES,
  ChatMessage,
  DEFAULT_PROVIDERS,
  GovernanceSettings,
  MemoryCategory,
  MemoryEntry,
  NavTabId,
  ProviderConfig,
  ProviderId,
  ProviderResponse,
  UsageRecord,
  WorkspaceProject,
} from '../../shared/newt-types';
import {AiApiService, OrchestrationResultDto} from './ai-api.service';
import {FirebaseService} from './firebase.service';

const SEED_PROJECT: WorkspaceProject = {
  id: 'newt_core_workspace',
  ownerId: 'local_founder',
  name: 'PROJECT NEWT Core Architecture',
  objective:
    'Design and ship a transparent, fault-tolerant multi-AI collaboration platform orchestrated by ChatGPT (GPT-6) with human founder final authority and strict API security.',
  activeLeadProvider: 'openai',
  createdAt: '2026-11-26T00:00:00.000Z',
  updatedAt: '2026-11-26T00:00:00.000Z',
};

const SEED_MEMORY: MemoryEntry[] = [
  {
    id: 'mem_obj_1',
    projectId: 'newt_core_workspace',
    ownerId: 'local_founder',
    category: 'objective',
    title: 'Primary Platform Mandate',
    content:
      'Coordinate OpenAI GPT-6, Anthropic Claude, Google Gemini, and DeepSeek via official server-side APIs while keeping all secrets off the browser and preserving Human Founder final approval.',
    providerId: 'founder',
    approvedByFounder: true,
    createdAt: '2026-11-26T00:05:00.000Z',
    updatedAt: '2026-11-26T00:05:00.000Z',
  },
  {
    id: 'mem_dec_1',
    projectId: 'newt_core_workspace',
    ownerId: 'local_founder',
    category: 'decision',
    title: 'Server-Side Adapter Registry & Zero-Trust Execution',
    content:
      'All provider API keys stay in server environment variables. Untrusted user code in Code Laboratory never executes on the Node.js production server; execution runs in an isolated browser Web Worker or sandboxed iframe.',
    providerId: 'openai',
    approvedByFounder: true,
    createdAt: '2026-11-26T00:10:00.000Z',
    updatedAt: '2026-11-26T00:10:00.000Z',
  },
  {
    id: 'mem_doc_1',
    projectId: 'newt_core_workspace',
    ownerId: 'local_founder',
    category: 'documentation',
    title: 'Capability Matrix Policy',
    content:
      'Never assume homogeneous provider parameters. Map Gemini 4 thinkingLevel cleanly, Anthropic extended thinking budget_tokens, OpenAI reasoning_effort, and DeepSeek reasoning_content per adapter.',
    providerId: 'anthropic',
    approvedByFounder: true,
    createdAt: '2026-11-26T00:15:00.000Z',
    updatedAt: '2026-11-26T00:15:00.000Z',
  },
  {
    id: 'mem_test_1',
    projectId: 'newt_core_workspace',
    ownerId: 'local_founder',
    category: 'test_result',
    title: 'Firestore Security Rules Eight Pillars Audit',
    content:
      'Validated strict ownerId matching, email_verified gate, Master Gate parent existence check, and zero shadow fields across /projects and /users collections.',
    providerId: 'deepseek',
    approvedByFounder: true,
    createdAt: '2026-11-26T00:20:00.000Z',
    updatedAt: '2026-11-26T00:20:00.000Z',
  },
];

@Injectable({providedIn: 'root'})
export class NewtStateService {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly destroyRef = inject(DestroyRef);
  private readonly firebase = inject(FirebaseService);
  private readonly api = inject(AiApiService);

  readonly activeTab = signal<NavTabId>('home');
  readonly mobileNavOpen = signal(false);
  readonly isFullscreen = signal(false);
  readonly theme = signal<'dark' | 'light'>('dark');

  readonly providers = signal<ProviderConfig[]>(
    DEFAULT_PROVIDERS.map((p) => ({
      ...p,
      availableModels: [...p.availableModels],
      sharedMemoryCategories: [...p.sharedMemoryCategories],
    })),
  );

  readonly activeProject = signal<WorkspaceProject>(SEED_PROJECT);
  readonly memoryEntries = signal<MemoryEntry[]>(SEED_MEMORY);
  readonly governance = signal<GovernanceSettings>({
    spendingLimitUsd: 25,
    rateLimitPerMinute: 30,
    theme: 'dark',
  });
  readonly serverSpentUsd = signal(0);
  readonly usageRecords = signal<UsageRecord[]>([]);

  readonly chatMessages = signal<ChatMessage[]>([
    {
      id: 'welcome_msg',
      sender: 'openai',
      senderLabel: 'ChatGPT (GPT-6) · Lead Coordinator',
      modelId: 'gpt-6',
      mode: 'coordinator',
      text: 'PROJECT NEWT workspace initialized. Google Gemini is ready for immediate server-side streaming; configure OpenAI, Anthropic, or DeepSeek server environment keys to engage full 4-model orchestration. All final architecture and memory commits remain under Human Founder authority.',
      timestamp: new Date().toISOString(),
    },
  ]);

  readonly lastOrchestration = signal<OrchestrationResultDto | null>(null);
  readonly activeStreamsCount = signal(0);
  readonly statusBanner = signal<string | null>(null);

  readonly totalTokens = computed(() =>
    this.usageRecords().reduce((acc, r) => acc + r.promptTokens + r.completionTokens, 0),
  );
  readonly totalCostUsd = computed(() => {
    const ledger = this.usageRecords().reduce((acc, r) => acc + r.estimatedCostUsd, 0);
    return Math.max(ledger, this.serverSpentUsd());
  });
  readonly configuredProvidersCount = computed(
    () => this.providers().filter((p) => p.configuredOnServer && p.enabled).length,
  );

  private unsubProjects: Unsubscribe | null = null;
  private unsubMemory: Unsubscribe | null = null;
  private unsubUsage: Unsubscribe | null = null;

  constructor() {
    if (isPlatformBrowser(this.platformId)) {
      this.applyThemeClass(this.theme());
      void this.refreshServerStatus();

      const onFullscreenChange = () => {
        if (!document.fullscreenElement && this.isFullscreen()) {
          // Keep workspace fullscreen state synced when user presses Escape from native fullscreen
          this.isFullscreen.set(false);
        } else if (document.fullscreenElement) {
          this.isFullscreen.set(true);
        }
      };
      document.addEventListener('fullscreenchange', onFullscreenChange);
      this.destroyRef.onDestroy(() => {
        document.removeEventListener('fullscreenchange', onFullscreenChange);
      });

      effect(() => {
        const user = this.firebase.user();
        const ready = this.firebase.authReady();
        if (!ready) return;

        this.teardownSubscriptions();
        if (user) {
          void this.attachFirestoreSync(user.uid);
        } else {
          this.activeProject.set(SEED_PROJECT);
          this.memoryEntries.set(SEED_MEMORY);
          this.usageRecords.set([]);
        }
      });
    }
  }

  private teardownSubscriptions(): void {
    this.unsubProjects?.();
    this.unsubMemory?.();
    this.unsubUsage?.();
    this.unsubProjects = null;
    this.unsubMemory = null;
    this.unsubUsage = null;
  }

  private async attachFirestoreSync(uid: string): Promise<void> {
    this.unsubProjects = this.firebase.subscribeProjects(uid, (projects) => {
      if (projects.length === 0) {
        const starter: WorkspaceProject = {
          ...SEED_PROJECT,
          id: `proj_${uid.slice(0, 12)}`,
          ownerId: uid,
        };
        this.activeProject.set(starter);
        void this.firebase.ensureDefaultProject(uid, starter);
        return;
      }
      const chosen = projects[0];
      this.activeProject.set(chosen);
      if (!this.unsubMemory) {
        this.unsubMemory = this.firebase.subscribeMemory(chosen.id, uid, (entries) => {
          this.memoryEntries.set(entries.length > 0 ? entries : []);
        });
      }
    });

    this.unsubUsage = this.firebase.subscribeUsage(uid, (records) => {
      this.usageRecords.set(records);
    });
  }

  async refreshServerStatus(): Promise<void> {
    try {
      const status = await this.api.getProviderStatus();
      this.providers.update((list) =>
        list.map((item) => {
          const match = status.providers.find((sp) => sp.id === item.id);
          if (!match) return item;
          return {
            ...item,
            configuredOnServer: match.configuredOnServer,
            enabled: match.enabled,
            capabilities: match.capabilities,
          };
        }),
      );
      this.governance.set(status.governance);
      this.serverSpentUsd.set(status.spentUsd);
    } catch (error) {
      console.error('Failed to load provider status:', error);
    }
  }

  setTab(tab: NavTabId): void {
    this.activeTab.set(tab);
    this.mobileNavOpen.set(false);
  }

  async toggleFullscreen(): Promise<void> {
    const next = !this.isFullscreen();
    this.isFullscreen.set(next);
    if (!next) {
      this.mobileNavOpen.set(false);
    }
    if (!isPlatformBrowser(this.platformId)) return;

    try {
      if (next && !document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      } else if (!next && document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {
      // Embedded iframes may block native browser Fullscreen API; expanded workspace fullscreen remains active.
    }
  }

  toggleTheme(): void {
    const next = this.theme() === 'dark' ? 'light' : 'dark';
    this.theme.set(next);
    this.governance.update((g) => ({...g, theme: next}));
    this.applyThemeClass(next);
    const uid = this.firebase.user()?.uid;
    if (uid) {
      void this.firebase.saveGovernance(uid, this.governance());
    }
  }

  private applyThemeClass(theme: 'dark' | 'light'): void {
    if (!isPlatformBrowser(this.platformId)) return;
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }

  updateProviderConfig(providerId: ProviderId, patch: Partial<ProviderConfig>): void {
    this.providers.update((list) =>
      list.map((p) => (p.id === providerId ? {...p, ...patch} : p)),
    );
  }

  toggleMemoryCategoryForProvider(providerId: ProviderId, category: MemoryCategory): void {
    this.providers.update((list) =>
      list.map((p) => {
        if (p.id !== providerId) return p;
        const exists = p.sharedMemoryCategories.includes(category);
        return {
          ...p,
          sharedMemoryCategories: exists
            ? p.sharedMemoryCategories.filter((c) => c !== category)
            : [...p.sharedMemoryCategories, category],
        };
      }),
    );
  }

  setAllMemoryCategoriesForProvider(providerId: ProviderId, shareAll: boolean): void {
    this.updateProviderConfig(providerId, {
      sharedMemoryCategories: shareAll ? [...ALL_MEMORY_CATEGORIES] : [],
    });
  }

  buildAuthorizedPromptForProvider(providerId: ProviderId, rawPrompt: string): string {
    const provider = this.providers().find((p) => p.id === providerId);
    const allowed = provider?.sharedMemoryCategories ?? [];
    return buildContextPrompt(rawPrompt, providerId, this.memoryEntries(), allowed);
  }

  async toggleProviderEnabled(providerId: ProviderId, enabled: boolean): Promise<void> {
    this.updateProviderConfig(providerId, {enabled});
    try {
      await this.api.updateGovernance({
        enabledProviders: {[providerId]: enabled},
      });
    } catch (error) {
      this.statusBanner.set(error instanceof Error ? error.message : 'Failed to update provider state.');
    }
  }

  async saveGovernanceLimits(spendingLimitUsd: number, rateLimitPerMinute: number): Promise<void> {
    const next: GovernanceSettings = {
      spendingLimitUsd,
      rateLimitPerMinute,
      theme: this.theme(),
    };
    this.governance.set(next);
    await this.api.updateGovernance(next);
    const uid = this.firebase.user()?.uid;
    if (uid) {
      await this.firebase.saveGovernance(uid, next);
    }
  }

  async addMemoryEntry(input: {
    category: MemoryCategory;
    title: string;
    content: string;
    providerId: MemoryEntry['providerId'];
    approvedByFounder: boolean;
    language?: string;
    versionTag?: string;
  }): Promise<void> {
    const now = new Date().toISOString();
    const project = this.activeProject();
    const uid = this.firebase.user()?.uid ?? 'local_founder';
    const id = `mem_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    const entry: MemoryEntry = {
      id,
      projectId: project.id,
      ownerId: uid,
      category: input.category,
      title: input.title.trim(),
      content: input.content.trim(),
      providerId: input.providerId,
      approvedByFounder: input.approvedByFounder,
      language: input.language,
      versionTag: input.versionTag,
      createdAt: now,
      updatedAt: now,
    };

    if (this.firebase.user()) {
      await this.firebase.saveMemoryEntry(project.id, uid, entry);
    } else {
      this.memoryEntries.update((list) => [entry, ...list]);
    }
  }

  async toggleMemoryApproval(entryId: string): Promise<void> {
    const target = this.memoryEntries().find((m) => m.id === entryId);
    if (!target) return;
    const nextApproved = !target.approvedByFounder;
    if (this.firebase.user()) {
      await this.firebase.toggleMemoryApproval(this.activeProject().id, entryId, nextApproved);
    } else {
      this.memoryEntries.update((list) =>
        list.map((m) => (m.id === entryId ? {...m, approvedByFounder: nextApproved} : m)),
      );
    }
  }

  async deleteMemoryEntry(entryId: string): Promise<void> {
    if (this.firebase.user()) {
      await this.firebase.deleteMemoryEntry(this.activeProject().id, entryId);
    } else {
      this.memoryEntries.update((list) => list.filter((m) => m.id !== entryId));
    }
  }

  async updateProjectMeta(name: string, objective: string): Promise<void> {
    const current = this.activeProject();
    this.activeProject.set({
      ...current,
      name: name.trim() || current.name,
      objective: objective.trim() || current.objective,
      updatedAt: new Date().toISOString(),
    });
    if (this.firebase.user()) {
      await this.firebase.updateProject(current.id, name, objective);
    }
  }

  recordProviderOutcome(
    resp: ProviderResponse,
    mode: UsageRecord['mode'],
  ): void {
    const record: UsageRecord = {
      id: `use_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      providerId: resp.providerId,
      modelId: resp.modelId,
      mode,
      promptTokens: resp.promptTokens,
      completionTokens: resp.completionTokens,
      estimatedCostUsd: resp.estimatedCostUsd,
      latencyMs: resp.latencyMs,
      status: resp.ok ? 'success' : 'error',
      errorMessage: resp.errorMessage,
      createdAt: new Date().toISOString(),
    };
    this.serverSpentUsd.update((s) => Math.round((s + resp.estimatedCostUsd) * 1_000_000) / 1_000_000);
    const uid = this.firebase.user()?.uid;
    if (uid) {
      void this.firebase.recordUsage(uid, record);
    } else {
      this.usageRecords.update((list) => [record, ...list]);
    }
  }
}
