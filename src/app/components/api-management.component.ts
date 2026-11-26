import {CommonModule} from '@angular/common';
import {ChangeDetectionStrategy, Component, inject, signal} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {AiApiService} from '../services/ai-api.service';
import {NewtStateService} from '../services/newt-state.service';
import {ProviderConfig, ProviderId} from '../../shared/newt-types';

@Component({
  selector: 'app-api-management',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-6">
      <header class="space-y-1">
        <h1 class="text-2xl font-semibold text-slate-900 dark:text-white">API Management &amp; Security Controls</h1>
        <p class="text-sm text-slate-600 dark:text-slate-300">
          All provider secrets stay exclusively on the backend server environment. Enable or disable providers, test live connectivity, and enforce rate and spending caps.
        </p>
      </header>

      <!-- Rate & Spending Governance -->
      <section class="glass-panel rounded-2xl p-6 space-y-4">
        <h2 class="text-base font-semibold text-slate-900 dark:text-white">Rate Limits &amp; Spending Guardrails</h2>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label for="spending-cap" class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Configurable Spending Limit (USD)
            </label>
            <input
              id="spending-cap"
              type="number"
              min="0"
              max="100000"
              step="1"
              [(ngModel)]="spendingLimitInput"
              class="w-full rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 px-3 py-2 text-sm font-mono tabular-nums text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label for="rate-limit" class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Rate Limit (Requests / Minute)
            </label>
            <input
              id="rate-limit"
              type="number"
              min="1"
              max="600"
              step="1"
              [(ngModel)]="rateLimitInput"
              class="w-full rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 px-3 py-2 text-sm font-mono tabular-nums text-slate-900 dark:text-white"
            />
          </div>
        </div>
        <div class="flex flex-wrap items-center justify-between gap-3">
          @if (saveMessage()) {
            <span class="text-xs text-emerald-600 dark:text-emerald-400">{{ saveMessage() }}</span>
          } @else {
            <span class="text-xs text-slate-500 dark:text-slate-400">
              Enforced on every backend /api/ai/* invocation.
            </span>
          }
          <button
            type="button"
            (click)="saveLimits()"
            class="px-4 py-2 rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-950 text-xs font-medium hover:opacity-90 cursor-pointer whitespace-nowrap shrink-0"
          >
            Save Governance Limits
          </button>
        </div>
      </section>

      <!-- Provider Connectors Table -->
      <section class="glass-panel rounded-2xl p-6 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="text-base font-semibold text-slate-900 dark:text-white">Server-Side Provider Connectors</h2>
            <p class="text-xs text-slate-500 dark:text-slate-400">
              Configure keys via your server environment Secrets panel; never enter secrets in browser fields.
            </p>
          </div>
          <button
            type="button"
            (click)="state.refreshServerStatus()"
            class="px-3.5 py-1.5 rounded-lg bg-white/90 dark:bg-white/5 border border-slate-300 dark:border-white/10 text-xs font-medium text-slate-900 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer whitespace-nowrap shrink-0"
          >
            Re-check Server Env
          </button>
        </div>

        <div class="divide-y divide-slate-200/70 dark:divide-white/10">
          @for (p of state.providers(); track p.id) {
            <div class="py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div class="space-y-1">
                <div class="flex flex-wrap items-center gap-2">
                  <span class="text-sm font-semibold text-slate-900 dark:text-white">{{ p.name }}</span>
                  <span aria-hidden="true" class="text-slate-400">·</span>
                  <span class="text-xs font-mono text-slate-500 dark:text-slate-400">{{ p.envVarName }}</span>
                </div>
                <p class="text-xs text-slate-600 dark:text-slate-300">
                  Server Secret Status:
                  <strong [class]="p.configuredOnServer ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'">
                    {{ p.configuredOnServer ? 'Detected on Backend' : 'Not Detected in Server Env' }}
                  </strong>
                </p>
                @if (testResults()[p.id]; as tr) {
                  <p class="text-xs font-mono" [class]="tr.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'">
                    {{ tr.message }}
                  </p>
                }
              </div>

              <div class="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  (click)="testConnectivity(p)"
                  [disabled]="testingId() === p.id"
                  class="px-3.5 py-1.5 rounded-lg bg-white/90 dark:bg-white/5 border border-slate-300 dark:border-white/10 text-xs font-medium text-slate-900 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer whitespace-nowrap"
                >
                  {{ testingId() === p.id ? 'Testing...' : 'Test Connection' }}
                </button>
                <button
                  type="button"
                  (click)="state.toggleProviderEnabled(p.id, !p.enabled)"
                  class="px-3.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap"
                  [class]="p.enabled
                    ? 'bg-rose-600/10 text-rose-600 dark:text-rose-400 hover:bg-rose-600/20'
                    : 'bg-emerald-600/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-600/20'"
                >
                  {{ p.enabled ? 'Disable Provider' : 'Enable Provider' }}
                </button>
              </div>
            </div>
          }
        </div>
      </section>
    </div>
  `,
})
export class ApiManagementComponent {
  readonly state = inject(NewtStateService);
  private readonly api = inject(AiApiService);

  spendingLimitInput = this.state.governance().spendingLimitUsd;
  rateLimitInput = this.state.governance().rateLimitPerMinute;
  readonly saveMessage = signal<string | null>(null);
  readonly testingId = signal<ProviderId | null>(null);
  readonly testResults = signal<Partial<Record<ProviderId, {ok: boolean; message: string}>>>({});

  async saveLimits(): Promise<void> {
    await this.state.saveGovernanceLimits(
      Number(this.spendingLimitInput),
      Number(this.rateLimitInput),
    );
    this.saveMessage.set('Governance limits updated on backend.');
    setTimeout(() => this.saveMessage.set(null), 3000);
  }

  async testConnectivity(p: ProviderConfig): Promise<void> {
    this.testingId.set(p.id);
    try {
      const res = await this.api.testProvider(p.id, p.modelId);
      this.state.recordProviderOutcome(res, 'single');
      this.testResults.update((map) => ({
        ...map,
        [p.id]: {
          ok: res.ok,
          message: res.ok
            ? `OK (${res.latencyMs}ms): ${res.text.slice(0, 60)}`
            : `${res.errorCode ?? 'ERROR'}: ${res.errorMessage}`,
        },
      }));
    } catch (error) {
      this.testResults.update((map) => ({
        ...map,
        [p.id]: {
          ok: false,
          message: error instanceof Error ? error.message : 'Test failed.',
        },
      }));
    } finally {
      this.testingId.set(null);
    }
  }
}
