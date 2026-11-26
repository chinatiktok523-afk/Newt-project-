import {CommonModule} from '@angular/common';
import {ChangeDetectionStrategy, Component, computed, inject, signal} from '@angular/core';
import {NewtStateService} from '../services/newt-state.service';
import {FirebaseService} from '../services/firebase.service';

@Component({
  selector: 'app-newt-home',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-8">
      <!-- Hero Architecture Banner -->
      <section class="glass-panel rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
        <div class="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between gap-6">
          <div class="space-y-3">
            <p class="text-xs font-medium tracking-wide text-sky-600 dark:text-sky-400">
              Human-Governed Multi-AI Architecture
            </p>
            <h1 class="text-2xl sm:text-4xl font-semibold tracking-tight text-slate-900 dark:text-white leading-tight">
              Four specialist intelligence engines, one transparent workspace.
            </h1>
            <p class="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
              ChatGPT (GPT-6) coordinates planning, task delegation, and synthesis across Anthropic Claude, Google Gemini, and DeepSeek over official server-side APIs—while the Human Founder holds final decision authority.
            </p>
          </div>

          <div class="flex flex-wrap items-center gap-3">
            <button
              type="button"
              (click)="state.setTab('chat')"
              class="px-5 py-2.5 rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-950 text-sm font-medium hover:opacity-90 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Open Multi-AI Chat
            </button>
            <button
              type="button"
              (click)="state.setTab('room')"
              class="px-5 py-2.5 rounded-xl bg-white/90 dark:bg-white/5 border border-slate-300 dark:border-white/15 text-slate-900 dark:text-slate-100 text-sm font-medium hover:bg-slate-100 dark:hover:bg-white/10 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Launch Collaboration Room
            </button>
            <button
              type="button"
              (click)="state.setTab('codelab')"
              class="px-4 py-2.5 rounded-xl text-sm font-medium text-slate-800 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
            >
              Code Laboratory
            </button>
          </div>

          <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-200/70 dark:border-white/10">
            <span>Active Project: <strong class="font-medium text-slate-800 dark:text-slate-200">{{ state.activeProject().name }}</strong></span>
            <span aria-hidden="true">·</span>
            <span class="tabular-nums">{{ state.configuredProvidersCount() }} / {{ state.providers().length }} Connectors Ready</span>
            <span aria-hidden="true">·</span>
            <span class="tabular-nums">{{ state.memoryEntries().length }} Shared Memory Records</span>
          </div>
        </div>

        <div class="lg:col-span-5 relative min-h-[220px] lg:min-h-full bg-slate-900 overflow-hidden">
          @if (!heroImageFailed()) {
            <img
              src="/assets/images/newt_orchestration_core_1795686346699.jpg"
              alt="Architectural optical glass prism representing four AI models converging on a titanium coordination bridge"
              referrerPolicy="no-referrer"
              (error)="heroImageFailed.set(true)"
              class="w-full h-full object-cover"
            />
          } @else {
            <div class="w-full h-full flex flex-col items-center justify-center p-8 bg-gradient-to-br from-slate-800 via-slate-900 to-slate-950 text-slate-300">
              <span class="text-sm font-medium">PROJECT NEWT Core Topology</span>
              <span class="text-xs text-slate-400 mt-1">OpenAI · Anthropic · Google · DeepSeek</span>
            </div>
          }
          <div class="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/20 to-transparent pointer-events-none"></div>
          <div class="absolute bottom-4 left-4 right-4 text-xs text-slate-200 flex items-center justify-between gap-4">
            <span>Lead Coordinator: ChatGPT (GPT-6)</span>
            <span>Authority: Human Founder</span>
          </div>
        </div>
      </section>

      <!-- Key Metrics Row -->
      <section class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div class="glass-panel rounded-xl p-5 space-y-1">
          <p class="text-xs text-slate-500 dark:text-slate-400">Active Server Connectors</p>
          <p class="text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
            {{ state.configuredProvidersCount() }} of 4
          </p>
          <p class="text-xs text-slate-500 dark:text-slate-400">Official backend SDK &amp; REST adapters</p>
        </div>
        <div class="glass-panel rounded-xl p-5 space-y-1">
          <p class="text-xs text-slate-500 dark:text-slate-400">Shared Memory Entries</p>
          <p class="text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
            {{ state.memoryEntries().length }}
          </p>
          <p class="text-xs text-slate-500 dark:text-slate-400">
            {{ approvedCount() }} founder-approved records
          </p>
        </div>
        <div class="glass-panel rounded-xl p-5 space-y-1">
          <p class="text-xs text-slate-500 dark:text-slate-400">Session Token Volume</p>
          <p class="text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
            {{ state.totalTokens() | number }}
          </p>
          <p class="text-xs text-slate-500 dark:text-slate-400">
            Spent: \${{ state.totalCostUsd().toFixed(4) }} / \${{ state.governance().spendingLimitUsd.toFixed(2) }}
          </p>
        </div>
        <div class="glass-panel rounded-xl p-5 space-y-1">
          <p class="text-xs text-slate-500 dark:text-slate-400">Database Persistence</p>
          <p class="text-2xl font-semibold text-slate-900 dark:text-white">
            {{ firebase.user() ? 'Cloud Synced' : 'Preview Session' }}
          </p>
          <p class="text-xs text-slate-500 dark:text-slate-400">
            {{ firebase.user() ? firebase.user()?.email : 'Sign in with Google to sync Firestore' }}
          </p>
        </div>
      </section>

      <!-- Live Provider Connectivity Matrix -->
      <section class="glass-panel rounded-2xl p-6 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 class="text-lg font-semibold text-slate-900 dark:text-white">Provider Connectivity &amp; Roles</h2>
            <p class="text-xs text-slate-500 dark:text-slate-400">
              Live server-side adapter status without exposing any credentials to the browser.
            </p>
          </div>
          <button
            type="button"
            (click)="state.refreshServerStatus()"
            class="px-3.5 py-2 rounded-lg bg-white/90 dark:bg-white/5 border border-slate-300 dark:border-white/10 text-xs font-medium text-slate-900 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Refresh Status
          </button>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          @for (p of state.providers(); track p.id) {
            <div class="glass-surface rounded-xl p-4 flex flex-col justify-between gap-3">
              <div class="space-y-1.5">
                <div class="flex items-center justify-between gap-2">
                  <span class="text-sm font-semibold text-slate-900 dark:text-white">{{ p.name }}</span>
                  <span
                    class="text-xs font-medium"
                    [class]="p.configuredOnServer && p.enabled ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'"
                  >
                    {{ !p.enabled ? 'Disabled' : p.configuredOnServer ? 'Connected' : 'Key Missing' }}
                  </span>
                </div>
                <p class="text-xs text-slate-600 dark:text-slate-300">{{ p.roleTitle }}</p>
                <p class="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">{{ p.modelId }}</p>
              </div>
              <div class="text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between pt-2 border-t border-slate-200/70 dark:border-white/10">
                <span>{{ p.vendor }}</span>
                <button
                  type="button"
                  (click)="state.setTab(p.configuredOnServer ? 'chat' : 'api')"
                  class="text-sky-600 dark:text-sky-400 hover:underline font-medium cursor-pointer"
                >
                  {{ p.configuredOnServer ? 'Open Chat' : 'Configure' }}
                </button>
              </div>
            </div>
          }
        </div>
      </section>

      <!-- Recent Shared Project Memory -->
      <section class="glass-panel rounded-2xl p-6 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 class="text-lg font-semibold text-slate-900 dark:text-white">Recent Shared Project Memory</h2>
            <p class="text-xs text-slate-500 dark:text-slate-400">
              Verified objectives, decisions, documentation, and test records shared across authorized models.
            </p>
          </div>
          <button
            type="button"
            (click)="state.setTab('workspace')"
            class="px-3.5 py-2 rounded-lg bg-white/90 dark:bg-white/5 border border-slate-300 dark:border-white/10 text-xs font-medium text-slate-900 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Manage Memory
          </button>
        </div>

        <div class="divide-y divide-slate-200/70 dark:divide-white/10">
          @for (entry of state.memoryEntries().slice(0, 4); track entry.id) {
            <div class="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div class="space-y-1 min-w-0">
                <h3 class="text-sm font-medium text-slate-900 dark:text-white truncate">{{ entry.title }}</h3>
                <p class="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">{{ entry.content }}</p>
                <div class="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>{{ entry.category }}</span>
                  <span aria-hidden="true">·</span>
                  <span>Author: {{ entry.providerId }}</span>
                  <span aria-hidden="true">·</span>
                  <span>{{ entry.approvedByFounder ? 'Founder Approved' : 'Pending Review' }}</span>
                </div>
              </div>
            </div>
          }
        </div>
      </section>
    </div>
  `,
})
export class NewtHomeComponent {
  readonly state = inject(NewtStateService);
  readonly firebase = inject(FirebaseService);
  readonly heroImageFailed = signal(false);

  readonly approvedCount = computed(
    () => this.state.memoryEntries().filter((m) => m.approvedByFounder).length,
  );
}
