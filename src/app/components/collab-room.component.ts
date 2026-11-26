import {CommonModule} from '@angular/common';
import {ChangeDetectionStrategy, Component, inject, signal} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {AiApiService, OrchestrationResultDto} from '../services/ai-api.service';
import {NewtStateService} from '../services/newt-state.service';
import {CollaborationMode, ProviderId, ProviderResponse} from '../../shared/newt-types';

type RoomMode = Exclude<CollaborationMode, 'single' | 'parallel'>;

@Component({
  selector: 'app-collab-room',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-6">
      <header class="space-y-1">
        <h1 class="text-2xl font-semibold text-slate-900 dark:text-white">Multi-AI Collaboration Room</h1>
        <p class="text-sm text-slate-600 dark:text-slate-300">
          Orchestrate Debate, Coordinator (ChatGPT GPT-6), Coding Pipeline, and Research Verification workflows with Human Founder final sign-off.
        </p>
      </header>

      <!-- Mode Selector -->
      <section class="glass-panel rounded-2xl p-5 space-y-4">
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          @for (m of modes; track m.id) {
            <button
              type="button"
              (click)="selectedMode.set(m.id)"
              class="text-left p-4 rounded-xl border transition-colors cursor-pointer"
              [class]="selectedMode() === m.id
                ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-950 dark:border-white'
                : 'glass-surface border-slate-200 dark:border-white/10 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/5'"
            >
              <p class="text-xs font-medium opacity-75">{{ m.code }}</p>
              <p class="text-sm font-semibold mt-0.5">{{ m.label }}</p>
              <p class="text-xs opacity-80 mt-1">{{ m.desc }}</p>
            </button>
          }
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-200/70 dark:border-white/10">
          <div>
            <label for="lead-coordinator-select" class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
              Active Lead Coordinator
            </label>
            <select
              id="lead-coordinator-select"
              [ngModel]="leadProviderId()"
              (ngModelChange)="leadProviderId.set($event)"
              class="w-full rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 px-3 py-2 text-sm text-slate-900 dark:text-white"
            >
              @for (p of state.providers(); track p.id) {
                <option [value]="p.id">
                  {{ p.name }} ({{ p.configuredOnServer ? 'Server Connected' : 'Server Key Missing' }})
                </option>
              }
            </select>
            <p class="text-xs text-slate-500 dark:text-slate-400 mt-1">
              ChatGPT (GPT-6) is the designated lead coordinator when OPENAI_API_KEY is configured; you may choose an active fallback coordinator if testing only Gemini.
            </p>
          </div>

          <div class="flex flex-col justify-between">
            <span class="text-xs font-medium text-slate-600 dark:text-slate-300">Active Participating Providers</span>
            <div class="flex flex-wrap gap-3 py-2">
              @for (p of state.providers(); track p.id) {
                <label class="flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    [checked]="participants()[p.id]"
                    (change)="toggleParticipant(p.id)"
                    class="rounded"
                  />
                  <span>{{ p.name }}</span>
                </label>
              }
            </div>
          </div>
        </div>

        <form (ngSubmit)="executeOrchestration()" class="space-y-3">
          <label for="orch-prompt" class="block text-xs font-medium text-slate-600 dark:text-slate-300">
            Collaboration Objective / Problem Statement
          </label>
          <textarea
            id="orch-prompt"
            name="orchPrompt"
            rows="3"
            [(ngModel)]="prompt"
            placeholder="Describe the engineering challenge, architecture trade-off, or research question..."
            class="w-full rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-white/10 p-3 text-sm text-slate-900 dark:text-white"
          ></textarea>

          @if (errorMessage()) {
            <p class="text-xs text-rose-600 dark:text-rose-400">{{ errorMessage() }}</p>
          }

          <div class="flex justify-end">
            <button
              type="submit"
              [disabled]="running()"
              class="px-5 py-2.5 rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-950 text-sm font-medium hover:opacity-90 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              {{ running() ? 'Orchestrating Models...' : 'Execute Collaboration Workflow' }}
            </button>
          </div>
        </form>
      </section>

      <!-- Results -->
      @if (result(); as res) {
        <div class="space-y-5">
          @for (stage of res.stages; track stage.stageName) {
            <section class="glass-panel rounded-2xl p-5 space-y-4">
              <h2 class="text-base font-semibold text-slate-900 dark:text-white">{{ stage.stageName }}</h2>
              <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
                @for (resp of stage.responses; track $index) {
                  <article class="glass-surface rounded-xl p-4 space-y-2">
                    <div class="flex items-center justify-between gap-2 text-xs">
                      <span class="font-semibold text-slate-900 dark:text-white">
                        {{ resp.providerId.toUpperCase() }} · {{ resp.roleLabel }}
                      </span>
                      <span class="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                        {{ resp.modelId }} · {{ resp.latencyMs }}ms
                      </span>
                    </div>
                    @if (resp.ok) {
                      <div class="text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">{{ resp.text }}</div>
                    } @else {
                      <p class="text-xs text-amber-600 dark:text-amber-400">{{ resp.errorMessage }}</p>
                    }
                  </article>
                }
              </div>
            </section>
          }

          @if (res.finalSynthesis; as synth) {
            <section class="glass-panel rounded-2xl p-6 space-y-4 border border-sky-500/30">
              <div class="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p class="text-xs font-medium text-sky-600 dark:text-sky-400">Consolidated Output Ready for Founder Review</p>
                  <h2 class="text-lg font-semibold text-slate-900 dark:text-white">
                    {{ synth.providerId.toUpperCase() }} ({{ synth.modelId }}) · {{ synth.roleLabel }}
                  </h2>
                </div>
                @if (synth.ok) {
                  <button
                    type="button"
                    (click)="approveAndCommitDecision(synth)"
                    class="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-500 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Founder Approve &amp; Commit to Memory
                  </button>
                }
              </div>
              @if (synth.ok) {
                <div class="text-sm text-slate-800 dark:text-slate-100 whitespace-pre-wrap leading-relaxed">{{ synth.text }}</div>
              } @else {
                <p class="text-sm text-rose-600 dark:text-rose-400">{{ synth.errorMessage }}</p>
              }
            </section>
          }
        </div>
      }
    </div>
  `,
})
export class CollabRoomComponent {
  readonly state = inject(NewtStateService);
  private readonly api = inject(AiApiService);

  readonly modes: {id: RoomMode; code: string; label: string; desc: string}[] = [
    {id: 'coordinator', code: 'Mode D', label: 'Coordinator Mode', desc: 'ChatGPT plans, delegates subtasks, and integrates outputs.'},
    {id: 'debate', code: 'Mode C', label: 'Debate Mode', desc: 'Models propose independently, critique flaws, and resolve by evidence.'},
    {id: 'coding', code: 'Mode E', label: 'Coding Pipeline', desc: 'Author writes code, Reviewer audits, Test Engineer verifies.'},
    {id: 'research', code: 'Mode F', label: 'Research Mode', desc: 'Parallel investigation with cross-source verification.'},
  ];

  readonly selectedMode = signal<RoomMode>('coordinator');
  readonly leadProviderId = signal<ProviderId>('openai');
  readonly participants = signal<Record<ProviderId, boolean>>({
    openai: true,
    anthropic: true,
    google: true,
    deepseek: true,
  });
  prompt = '';
  readonly running = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly result = signal<OrchestrationResultDto | null>(null);

  toggleParticipant(id: ProviderId): void {
    this.participants.update((p) => ({...p, [id]: !p[id]}));
  }

  async executeOrchestration(): Promise<void> {
    const text = this.prompt.trim();
    if (!text) {
      this.errorMessage.set('Enter an objective or problem statement first.');
      return;
    }
    this.errorMessage.set(null);
    this.running.set(true);

    try {
      const selected = this.state.providers().filter((p) => this.participants()[p.id]);
      const contextByProvider: Partial<Record<ProviderId, string>> = {};
      for (const p of selected) {
        contextByProvider[p.id] = this.state.buildAuthorizedPromptForProvider(p.id, text);
      }

      const outcome = await this.api.runOrchestration({
        mode: this.selectedMode(),
        prompt: text,
        leadProviderId: this.leadProviderId(),
        participants: selected,
        contextByProvider,
      });

      this.result.set(outcome);
      for (const s of outcome.stages) {
        for (const r of s.responses) {
          this.state.recordProviderOutcome(r, this.selectedMode());
        }
      }
      if (outcome.finalSynthesis) {
        this.state.recordProviderOutcome(outcome.finalSynthesis, this.selectedMode());
      }
      await this.state.addMemoryEntry({
        category: 'task_history',
        title: `${this.selectedMode().toUpperCase()} Run · ${text.slice(0, 60)}`,
        content: `Executed ${this.selectedMode()} orchestration across ${selected.length} provider(s).`,
        providerId: this.leadProviderId(),
        approvedByFounder: false,
      });
    } catch (error) {
      this.errorMessage.set(error instanceof Error ? error.message : 'Orchestration failed.');
    } finally {
      this.running.set(false);
    }
  }

  async approveAndCommitDecision(synth: ProviderResponse): Promise<void> {
    await this.state.addMemoryEntry({
      category: 'decision',
      title: `Founder-Approved ${this.selectedMode().toUpperCase()} Decision`,
      content: synth.text,
      providerId: synth.providerId,
      approvedByFounder: true,
    });
  }
}
