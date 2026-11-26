import {CommonModule} from '@angular/common';
import {ChangeDetectionStrategy, Component, inject} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {NewtStateService} from '../services/newt-state.service';
import {ProviderConfig, ThinkingLevelSetting} from '../../shared/newt-types';

@Component({
  selector: 'app-model-settings',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-6">
      <header class="space-y-1">
        <h1 class="text-2xl font-semibold text-slate-900 dark:text-white">Model Settings</h1>
        <p class="text-sm text-slate-600 dark:text-slate-300">
          Configure dynamic model IDs, provider-native reasoning levels, streaming, and tool calling. Providers expose only their authentic capabilities.
        </p>
      </header>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
        @for (p of state.providers(); track p.id) {
          <section class="glass-panel rounded-2xl p-6 space-y-4">
            <div class="flex items-center justify-between gap-3">
              <div>
                <p class="text-xs text-slate-500 dark:text-slate-400">{{ p.vendor }}</p>
                <h2 class="text-lg font-semibold text-slate-900 dark:text-white">{{ p.name }}</h2>
              </div>
              <span class="text-xs font-medium text-slate-500 dark:text-slate-400">
                {{ p.enabled ? 'Active' : 'Disabled' }}
              </span>
            </div>

            <div class="space-y-3">
              <div>
                <label [for]="'model-preset-' + p.id" class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Recommended Model Preset
                </label>
                <select
                  [id]="'model-preset-' + p.id"
                  [ngModel]="p.modelId"
                  (ngModelChange)="updateModelId(p, $event)"
                  class="w-full rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 px-3 py-2 text-xs font-mono text-slate-900 dark:text-white"
                >
                  @for (m of p.availableModels; track m) {
                    <option [value]="m">{{ m }}</option>
                  }
                </select>
              </div>

              <div>
                <label [for]="'model-custom-' + p.id" class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Custom Dynamic Model ID
                </label>
                <input
                  [id]="'model-custom-' + p.id"
                  type="text"
                  [ngModel]="p.modelId"
                  (ngModelChange)="updateModelId(p, $event)"
                  class="w-full rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 px-3 py-2 text-xs font-mono text-slate-900 dark:text-white"
                />
              </div>

              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label [for]="'thinking-level-' + p.id" class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Reasoning / Thinking Depth
                  </label>
                  <select
                    [id]="'thinking-level-' + p.id"
                    [disabled]="!p.capabilities.thinking"
                    [ngModel]="p.thinkingLevel"
                    (ngModelChange)="updateThinkingLevel(p, $event)"
                    class="w-full rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 px-3 py-2 text-xs text-slate-900 dark:text-white"
                  >
                    @for (lvl of p.capabilities.supportedThinkingLevels; track lvl) {
                      <option [value]="lvl">{{ lvl }}</option>
                    }
                  </select>
                </div>

                <div>
                  <label [for]="'max-tokens-' + p.id" class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Max Output Tokens
                  </label>
                  <input
                    [id]="'max-tokens-' + p.id"
                    type="number"
                    min="128"
                    max="8192"
                    [ngModel]="p.maxOutputTokens"
                    (ngModelChange)="state.updateProviderConfig(p.id, { maxOutputTokens: +$event })"
                    class="w-full rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 px-3 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div class="flex flex-wrap gap-4 pt-2 text-xs text-slate-700 dark:text-slate-200">
                <label class="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    [checked]="p.thinkingEnabled"
                    [disabled]="!p.capabilities.thinking"
                    (change)="state.updateProviderConfig(p.id, { thinkingEnabled: !p.thinkingEnabled })"
                    class="rounded"
                  />
                  <span>Thinking Mode</span>
                </label>

                <label class="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    [checked]="p.streamingEnabled"
                    [disabled]="!p.capabilities.streaming"
                    (change)="state.updateProviderConfig(p.id, { streamingEnabled: !p.streamingEnabled })"
                    class="rounded"
                  />
                  <span>Streaming SSE</span>
                </label>

                <label class="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    [checked]="p.toolCallingEnabled"
                    [disabled]="!p.capabilities.toolCalling"
                    (change)="state.updateProviderConfig(p.id, { toolCallingEnabled: !p.toolCallingEnabled })"
                    class="rounded"
                  />
                  <span>Tool Calling {{ p.capabilities.toolCalling ? '' : '(Unsupported)' }}</span>
                </label>
              </div>
            </div>
          </section>
        }
      </div>
    </div>
  `,
})
export class ModelSettingsComponent {
  readonly state = inject(NewtStateService);

  updateModelId(p: ProviderConfig, modelId: string): void {
    const trimmed = modelId.trim();
    if (trimmed) {
      this.state.updateProviderConfig(p.id, {modelId: trimmed});
    }
  }

  updateThinkingLevel(p: ProviderConfig, level: ThinkingLevelSetting): void {
    this.state.updateProviderConfig(p.id, {thinkingLevel: level});
  }
}
