import {CommonModule} from '@angular/common';
import {ChangeDetectionStrategy, Component, inject, signal} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {AiApiService, OrchestrationResultDto} from '../services/ai-api.service';
import {NewtStateService} from '../services/newt-state.service';
import {ProviderId} from '../../shared/newt-types';

@Component({
  selector: 'app-research-center',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-6">
      <header class="space-y-1">
        <h1 class="text-2xl font-semibold text-slate-900 dark:text-white">Research Center</h1>
        <p class="text-sm text-slate-600 dark:text-slate-300">
          Investigate technical questions independently across models, verify claims against primary evidence, and publish Technical Documentation to Shared Project Memory.
        </p>
      </header>

      <section class="glass-panel rounded-2xl p-6 space-y-4">
        <form (ngSubmit)="runResearch()" class="space-y-4">
          <div>
            <label for="research-query" class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
              Research Question or Verification Topic
            </label>
            <textarea
              id="research-query"
              name="researchQuery"
              rows="3"
              [(ngModel)]="queryText"
              placeholder="e.g., Compare WebAssembly vs isolated Web Workers for zero-trust client sandboxing..."
              class="w-full rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-white/10 p-3 text-sm text-slate-900 dark:text-white"
            ></textarea>
          </div>

          <div class="flex flex-wrap items-center justify-between gap-4">
            <div class="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <span>Synthesis Lead:</span>
              <select
                aria-label="Synthesis lead provider"
                [ngModel]="leadId()"
                (ngModelChange)="leadId.set($event)"
                name="leadId"
                class="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
              >
                @for (p of state.providers(); track p.id) {
                  <option [value]="p.id">{{ p.name }}</option>
                }
              </select>
            </div>

            <button
              type="submit"
              [disabled]="loading()"
              class="px-5 py-2.5 rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-950 text-xs font-medium hover:opacity-90 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              {{ loading() ? 'Investigating & Verifying...' : 'Run Verified Research' }}
            </button>
          </div>

          @if (errorMsg()) {
            <p class="text-xs text-rose-600 dark:text-rose-400">{{ errorMsg() }}</p>
          }
        </form>
      </section>

      @if (report(); as rep) {
        <div class="space-y-5">
          @for (stage of rep.stages; track stage.stageName) {
            <section class="glass-panel rounded-2xl p-5 space-y-4">
              <h2 class="text-base font-semibold text-slate-900 dark:text-white">{{ stage.stageName }}</h2>
              <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
                @for (item of stage.responses; track $index) {
                  <article class="glass-surface rounded-xl p-4 space-y-2">
                    <div class="flex items-center justify-between text-xs">
                      <span class="font-semibold text-slate-900 dark:text-white">{{ item.providerId.toUpperCase() }}</span>
                      <span class="font-mono text-slate-500 dark:text-slate-400">{{ item.modelId }}</span>
                    </div>
                    @if (item.ok) {
                      <div class="text-xs text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">{{ item.text }}</div>
                    } @else {
                      <p class="text-xs text-amber-600 dark:text-amber-400">{{ item.errorMessage }}</p>
                    }
                  </article>
                }
              </div>
            </section>
          }

          @if (rep.finalSynthesis; as synth) {
            <section class="glass-panel rounded-2xl p-6 space-y-4 border border-sky-500/30">
              <div class="flex flex-wrap items-center justify-between gap-3">
                <h2 class="text-lg font-semibold text-slate-900 dark:text-white">Verified Research Brief</h2>
                @if (synth.ok) {
                  <button
                    type="button"
                    (click)="publishDocumentation(synth.text)"
                    class="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-500 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Publish to Technical Documentation
                  </button>
                }
              </div>
              <div class="text-sm text-slate-800 dark:text-slate-100 whitespace-pre-wrap leading-relaxed">
                {{ synth.ok ? synth.text : synth.errorMessage }}
              </div>
            </section>
          }
        </div>
      }
    </div>
  `,
})
export class ResearchCenterComponent {
  readonly state = inject(NewtStateService);
  private readonly api = inject(AiApiService);

  queryText = '';
  readonly leadId = signal<ProviderId>('openai');
  readonly loading = signal(false);
  readonly errorMsg = signal<string | null>(null);
  readonly report = signal<OrchestrationResultDto | null>(null);

  async runResearch(): Promise<void> {
    const q = this.queryText.trim();
    if (!q) {
      this.errorMsg.set('Enter a research question first.');
      return;
    }
    this.errorMsg.set(null);
    this.loading.set(true);

    try {
      const enabledProviders = this.state.providers().filter((p) => p.enabled);
      const contextByProvider: Partial<Record<ProviderId, string>> = {};
      for (const p of enabledProviders) {
        contextByProvider[p.id] = this.state.buildAuthorizedPromptForProvider(p.id, q);
      }

      const res = await this.api.runOrchestration({
        mode: 'research',
        prompt: q,
        leadProviderId: this.leadId(),
        participants: enabledProviders,
        contextByProvider,
      });
      this.report.set(res);
      for (const s of res.stages) {
        for (const r of s.responses) {
          this.state.recordProviderOutcome(r, 'research');
        }
      }
      if (res.finalSynthesis) {
        this.state.recordProviderOutcome(res.finalSynthesis, 'research');
      }
    } catch (error) {
      this.errorMsg.set(error instanceof Error ? error.message : 'Research run failed.');
    } finally {
      this.loading.set(false);
    }
  }

  async publishDocumentation(content: string): Promise<void> {
    await this.state.addMemoryEntry({
      category: 'documentation',
      title: `Verified Research · ${this.queryText.slice(0, 60) || 'Technical Brief'}`,
      content,
      providerId: this.leadId(),
      approvedByFounder: true,
    });
  }
}
