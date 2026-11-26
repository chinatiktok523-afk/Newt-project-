import {CommonModule} from '@angular/common';
import {ChangeDetectionStrategy, Component, computed, inject} from '@angular/core';
import {NewtStateService} from '../services/newt-state.service';
import {ProviderId} from '../../shared/newt-types';

@Component({
  selector: 'app-usage-costs',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-6">
      <header class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 class="text-2xl font-semibold text-slate-900 dark:text-white">Usage &amp; Cost Telemetry</h1>
          <p class="text-sm text-slate-600 dark:text-slate-300">
            Real token accounting, latency metrics, and spending-cap enforcement across every AI invocation.
          </p>
        </div>
        <button
          type="button"
          (click)="exportCsv()"
          class="px-4 py-2 rounded-xl bg-white/90 dark:bg-white/5 border border-slate-300 dark:border-white/15 text-xs font-medium text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer whitespace-nowrap shrink-0 self-start"
        >
          Export CSV Ledger
        </button>
      </header>

      <!-- Budget Utilization -->
      <section class="glass-panel rounded-2xl p-6 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span class="font-medium text-slate-900 dark:text-white">Spending Cap Utilization</span>
          <span class="font-mono tabular-nums text-slate-700 dark:text-slate-200">
            \${{ state.totalCostUsd().toFixed(4) }} / \${{ state.governance().spendingLimitUsd.toFixed(2) }}
          </span>
        </div>
        <div class="w-full h-2.5 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
          <div
            class="h-full bg-sky-500 transition-all"
            [style.width.%]="budgetPercent()"
          ></div>
        </div>
        <div class="flex flex-wrap items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>Rate Guard: {{ state.governance().rateLimitPerMinute }} requests / min</span>
          <span class="tabular-nums">{{ budgetPercent().toFixed(1) }}% used</span>
        </div>
      </section>

      <!-- Provider Summary -->
      <section class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        @for (row of providerSummary(); track row.id) {
          <div class="glass-panel rounded-xl p-4 space-y-1">
            <p class="text-xs font-medium text-slate-500 dark:text-slate-400">{{ row.name }}</p>
            <p class="text-xl font-semibold tabular-nums text-slate-900 dark:text-white">
              {{ row.tokens | number }} tok
            </p>
            <p class="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {{ row.calls }} call(s) · \${{ row.cost.toFixed(4) }}
            </p>
          </div>
        }
      </section>

      <!-- Invocation Ledger -->
      <section class="glass-panel rounded-2xl p-6 space-y-4">
        <h2 class="text-base font-semibold text-slate-900 dark:text-white">Request Ledger</h2>
        @if (state.usageRecords().length > 0) {
          <div class="overflow-x-auto">
            <table class="w-full text-left border-collapse text-xs">
              <thead>
                <tr class="border-b border-slate-200 dark:border-white/10 text-slate-500 dark:text-slate-400">
                  <th class="py-2.5 pr-3 font-medium">Provider</th>
                  <th class="py-2.5 px-3 font-medium">Model</th>
                  <th class="py-2.5 px-3 font-medium">Mode</th>
                  <th class="py-2.5 px-3 font-medium text-right">Tokens</th>
                  <th class="py-2.5 px-3 font-medium text-right">Latency</th>
                  <th class="py-2.5 px-3 font-medium text-right">Est. Cost</th>
                  <th class="py-2.5 pl-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-200/60 dark:divide-white/5">
                @for (rec of state.usageRecords(); track rec.id) {
                  <tr class="hover:bg-slate-100/60 dark:hover:bg-white/5">
                    <td class="py-2.5 pr-3 font-medium text-slate-900 dark:text-white">{{ rec.providerId }}</td>
                    <td class="py-2.5 px-3 font-mono text-slate-600 dark:text-slate-300">{{ rec.modelId }}</td>
                    <td class="py-2.5 px-3 text-slate-600 dark:text-slate-300">{{ rec.mode }}</td>
                    <td class="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                      {{ rec.promptTokens + rec.completionTokens | number }}
                    </td>
                    <td class="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {{ rec.latencyMs }}ms
                    </td>
                    <td class="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                      \${{ rec.estimatedCostUsd.toFixed(5) }}
                    </td>
                    <td class="py-2.5 pl-3">
                      <span [class]="rec.status === 'success' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'">
                        {{ rec.status === 'success' ? 'Success' : 'Error' }}
                      </span>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        } @else {
          <div class="py-8 text-center space-y-3">
            <p class="text-sm text-slate-500 dark:text-slate-400">
              No provider requests recorded in this session yet.
            </p>
            <button
              type="button"
              (click)="state.setTab('chat')"
              class="px-4 py-2 rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-950 text-xs font-medium cursor-pointer"
            >
              Send First Query
            </button>
          </div>
        }
      </section>
    </div>
  `,
})
export class UsageCostsComponent {
  readonly state = inject(NewtStateService);

  readonly budgetPercent = computed(() => {
    const cap = this.state.governance().spendingLimitUsd;
    if (cap <= 0) return 100;
    return Math.min(100, (this.state.totalCostUsd() / cap) * 100);
  });

  readonly providerSummary = computed(() => {
    const records = this.state.usageRecords();
    const map: Record<ProviderId, {tokens: number; calls: number; cost: number}> = {
      openai: {tokens: 0, calls: 0, cost: 0},
      anthropic: {tokens: 0, calls: 0, cost: 0},
      google: {tokens: 0, calls: 0, cost: 0},
      deepseek: {tokens: 0, calls: 0, cost: 0},
    };
    for (const r of records) {
      map[r.providerId].tokens += r.promptTokens + r.completionTokens;
      map[r.providerId].calls += 1;
      map[r.providerId].cost += r.estimatedCostUsd;
    }
    return this.state.providers().map((p) => ({
      id: p.id,
      name: p.name,
      ...map[p.id],
    }));
  });

  exportCsv(): void {
    const header = 'timestamp,provider,model,mode,prompt_tokens,completion_tokens,latency_ms,cost_usd,status\n';
    const rows = this.state
      .usageRecords()
      .map(
        (r) =>
          `${r.createdAt},${r.providerId},${r.modelId},${r.mode},${r.promptTokens},${r.completionTokens},${r.latencyMs},${r.estimatedCostUsd},${r.status}`,
      )
      .join('\n');
    const blob = new Blob([header + rows], {type: 'text/csv;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'newt_usage_ledger.csv';
    a.click();
    URL.revokeObjectURL(url);
  }
}
