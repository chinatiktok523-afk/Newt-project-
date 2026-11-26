import {CommonModule} from '@angular/common';
import {ChangeDetectionStrategy, Component, inject} from '@angular/core';
import {NewtStateService} from '../services/newt-state.service';
import {MEMORY_CATEGORY_LABELS} from '../../shared/newt-types';

@Component({
  selector: 'app-ai-team',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-6">
      <header class="space-y-1">
        <h1 class="text-2xl font-semibold text-slate-900 dark:text-white">AI Team &amp; Command Hierarchy</h1>
        <p class="text-sm text-slate-600 dark:text-slate-300">
          Human Founder retains final approval authority. ChatGPT (GPT-6) serves as Lead Coordinator across independent official API connectors.
        </p>
      </header>

      <!-- Human Founder Anchor Card -->
      <section class="glass-panel rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div class="space-y-1">
          <p class="text-xs font-medium text-sky-600 dark:text-sky-400">Final Decision Authority</p>
          <h2 class="text-lg font-semibold text-slate-900 dark:text-white">Human Founder</h2>
          <p class="text-sm text-slate-600 dark:text-slate-300 max-w-3xl">
            Controls which Shared Project Memory slices each model receives, sets rate and spending caps, enables or removes providers, and approves architectural decisions before commitment.
          </p>
        </div>
        <div class="flex items-center gap-3 shrink-0">
          <button
            type="button"
            (click)="state.setTab('workspace')"
            class="px-4 py-2 rounded-xl bg-white/90 dark:bg-white/5 border border-slate-300 dark:border-white/15 text-xs font-medium text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer whitespace-nowrap shrink-0"
          >
            Memory Permissions
          </button>
          <button
            type="button"
            (click)="state.setTab('api')"
            class="px-4 py-2 rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-950 text-xs font-medium hover:opacity-90 cursor-pointer whitespace-nowrap shrink-0"
          >
            Governance Rules
          </button>
        </div>
      </section>

      <!-- Provider Team Grid -->
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
        @for (p of state.providers(); track p.id) {
          <article class="glass-panel rounded-2xl p-6 flex flex-col justify-between gap-5">
            <div class="space-y-3">
              <div class="flex items-start justify-between gap-4">
                <div>
                  <p class="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {{ p.vendor }}
                    <span aria-hidden="true">·</span>
                    {{ p.isLeadCoordinator ? 'Lead Coordinator' : 'Specialist Collaborator' }}
                  </p>
                  <h3 class="text-xl font-semibold text-slate-900 dark:text-white mt-0.5">{{ p.name }}</h3>
                  <p class="text-sm text-slate-600 dark:text-slate-300">{{ p.roleTitle }}</p>
                </div>
                <span
                  class="text-xs font-medium whitespace-nowrap shrink-0"
                  [class]="p.configuredOnServer && p.enabled ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'"
                >
                  {{ !p.enabled ? 'Disabled' : p.configuredOnServer ? 'Server Ready' : 'Not Configured' }}
                </span>
              </div>

              @if (p.isLeadCoordinator) {
                <p class="text-xs text-slate-600 dark:text-slate-300 glass-surface rounded-xl p-3">
                  Responsibilities: Project coordination, task distribution, architecture planning, reviewing contributions, resolving disagreements via evidence, integrating code/research, and producing consolidated briefs. Communicates strictly via backend orchestration—never simulates other models.
                </p>
              }

              <div class="grid grid-cols-2 gap-3 text-xs">
                <div class="glass-surface rounded-lg p-3">
                  <p class="text-slate-500 dark:text-slate-400">Active Model ID</p>
                  <p class="font-mono font-medium text-slate-900 dark:text-white mt-0.5 truncate">{{ p.modelId }}</p>
                </div>
                <div class="glass-surface rounded-lg p-3">
                  <p class="text-slate-500 dark:text-slate-400">Thinking / Reasoning</p>
                  <p class="font-medium text-slate-900 dark:text-white mt-0.5">
                    {{ p.thinkingEnabled ? p.thinkingLevel : 'Off' }}
                  </p>
                </div>
              </div>

              <div class="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-3 gap-y-1">
                <span>Streaming: {{ p.capabilities.streaming ? 'Supported' : 'No' }}</span>
                <span aria-hidden="true">·</span>
                <span>Tool Calling: {{ p.capabilities.toolCalling ? 'Supported' : 'No' }}</span>
                <span aria-hidden="true">·</span>
                <span>Structured JSON: {{ p.capabilities.structuredJson ? 'Supported' : 'No' }}</span>
              </div>

              <div class="text-xs text-slate-500 dark:text-slate-400">
                <span class="font-medium text-slate-700 dark:text-slate-200">Authorized Memory Scopes:</span>
                {{ formatScopes(p.sharedMemoryCategories) }}
              </div>
            </div>

            <div class="flex items-center justify-between gap-3 pt-3 border-t border-slate-200/70 dark:border-white/10">
              <button
                type="button"
                (click)="state.setTab('models')"
                class="text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                Tune Model Settings
              </button>
              <button
                type="button"
                (click)="state.setTab('chat')"
                class="px-3.5 py-1.5 rounded-lg bg-slate-900 text-white dark:bg-white dark:text-slate-950 text-xs font-medium hover:opacity-90 cursor-pointer whitespace-nowrap shrink-0"
              >
                Message {{ p.vendor }}
              </button>
            </div>
          </article>
        }
      </div>
    </div>
  `,
})
export class AiTeamComponent {
  readonly state = inject(NewtStateService);

  formatScopes(scopes: (keyof typeof MEMORY_CATEGORY_LABELS)[]): string {
    if (scopes.length === 0) return 'None (Isolated)';
    return scopes.map((s) => MEMORY_CATEGORY_LABELS[s]).join(' · ');
  }
}
