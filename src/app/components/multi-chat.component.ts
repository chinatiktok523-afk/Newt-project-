import {CommonModule} from '@angular/common';
import {ChangeDetectionStrategy, Component, inject, signal} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {AiApiService} from '../services/ai-api.service';
import {NewtStateService} from '../services/newt-state.service';
import {ChatMessage, ProviderId, ProviderResponse} from '../../shared/newt-types';

@Component({
  selector: 'app-multi-chat',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-6">
      <header class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 class="text-2xl font-semibold text-slate-900 dark:text-white">Multi-AI Chat</h1>
          <p class="text-sm text-slate-600 dark:text-slate-300">
            Switch between Single AI streaming (Mode A) and simultaneous Parallel queries (Mode B) with per-provider memory context control.
          </p>
        </div>

        <div class="flex items-center gap-1 p-1 rounded-xl glass-surface self-start">
          <button
            type="button"
            (click)="mode.set('single')"
            class="px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            [class]="mode() === 'single' ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950' : 'text-slate-600 dark:text-slate-300'"
          >
            Mode A · Single AI
          </button>
          <button
            type="button"
            (click)="mode.set('parallel')"
            class="px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            [class]="mode() === 'parallel' ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950' : 'text-slate-600 dark:text-slate-300'"
          >
            Mode B · Parallel
          </button>
        </div>
      </header>

      <!-- Provider Selection Bar -->
      <section class="glass-panel rounded-2xl p-4 space-y-3">
        @if (mode() === 'single') {
          <div class="flex flex-wrap items-center justify-between gap-4">
            <div class="flex flex-wrap items-center gap-2">
              <span class="text-xs font-medium text-slate-500 dark:text-slate-400 mr-1">Target Model:</span>
              @for (p of state.providers(); track p.id) {
                <button
                  type="button"
                  (click)="selectedSingleProvider.set(p.id)"
                  class="px-3 py-1.5 rounded-lg text-xs font-medium border whitespace-nowrap shrink-0 cursor-pointer"
                  [class]="selectedSingleProvider() === p.id
                    ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-950 dark:border-white'
                    : 'bg-white/90 dark:bg-white/5 border-slate-300 dark:border-white/10 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10'"
                >
                  {{ p.name }}
                </button>
              }
              <select
                aria-label="Active model ID for selected provider"
                [ngModel]="selectedProviderObj().modelId"
                (ngModelChange)="updateSelectedModelId($event)"
                class="rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-white/10 px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-white"
              >
                @for (m of selectedProviderObj().availableModels; track m) {
                  <option [value]="m">{{ m }}</option>
                }
              </select>
            </div>
            <label class="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
              <input type="checkbox" [ngModel]="includeProjectMemory()" (ngModelChange)="includeProjectMemory.set($event)" class="rounded" />
              Inject authorized Shared Project Memory
            </label>
          </div>
        } @else {
          <div class="flex flex-wrap items-center justify-between gap-4">
            <div class="flex flex-wrap items-center gap-3">
              <span class="text-xs font-medium text-slate-500 dark:text-slate-400">Parallel Targets:</span>
              @for (p of state.providers(); track p.id) {
                <label class="flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    [checked]="parallelSelection()[p.id]"
                    (change)="toggleParallelProvider(p.id)"
                    class="rounded"
                  />
                  <span>{{ p.name }}</span>
                </label>
              }
            </div>
            <label class="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
              <input type="checkbox" [ngModel]="includeProjectMemory()" (ngModelChange)="includeProjectMemory.set($event)" class="rounded" />
              Inject authorized Shared Project Memory
            </label>
          </div>
        }
      </section>

      <!-- Transcript -->
      <section
        data-testid="chat-transcript"
        [class]="state.isFullscreen() ? 'glass-panel rounded-2xl p-5 space-y-4 min-h-[420px] max-h-[calc(100vh-290px)] overflow-y-auto' : 'glass-panel rounded-2xl p-5 space-y-4 min-h-[380px] max-h-[540px] overflow-y-auto'"
      >
        @for (msg of state.chatMessages(); track msg.id) {
          <article class="glass-surface rounded-xl p-4 space-y-2">
            <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div class="flex items-center gap-2">
                <span class="font-semibold text-slate-900 dark:text-white">{{ msg.senderLabel }}</span>
                @if (msg.modelId) {
                  <span aria-hidden="true" class="text-slate-400">·</span>
                  <span class="font-mono text-slate-500 dark:text-slate-400">{{ msg.modelId }}</span>
                }
              </div>
              <div class="flex items-center gap-3 text-slate-500 dark:text-slate-400 tabular-nums">
                @if (msg.tokens) {
                  <span>{{ msg.tokens }} tok</span>
                }
                @if (msg.sender !== 'founder' && msg.text) {
                  <button
                    type="button"
                    (click)="saveMessageToMemory(msg)"
                    class="text-sky-600 dark:text-sky-400 hover:underline font-medium cursor-pointer"
                  >
                    Save to Memory
                  </button>
                }
              </div>
            </div>

            @if (msg.thinkingSummary) {
              <details class="text-xs text-slate-500 dark:text-slate-400 glass-panel rounded-lg p-2.5">
                <summary class="cursor-pointer font-medium">Reasoning Trace</summary>
                <p class="mt-2 whitespace-pre-wrap font-mono text-[11px]">{{ msg.thinkingSummary }}</p>
              </details>
            }

            @if (msg.errorMessage) {
              <p class="text-sm text-rose-600 dark:text-rose-400">{{ msg.errorMessage }}</p>
            } @else {
              <div class="text-sm text-slate-800 dark:text-slate-100 whitespace-pre-wrap leading-relaxed">{{ msg.text }}</div>
            }
          </article>
        }

        @if (isSubmitting() || streamingBuffer()) {
          <article class="glass-surface rounded-xl p-4 space-y-2 border border-sky-500/30">
            <div class="flex items-center gap-2 text-xs text-sky-600 dark:text-sky-400">
              <span class="inline-block w-2 h-2 rounded-full bg-sky-500 animate-pulse" aria-hidden="true"></span>
              <span class="font-medium">
                {{ streamingBuffer() ? 'Streaming live response from ' + streamingLabel() + '...' : 'Awaiting server response from ' + (streamingLabel() || selectedSingleProviderName()) + '...' }}
              </span>
            </div>
            @if (streamingBuffer()) {
              <div class="text-sm text-slate-800 dark:text-slate-100 whitespace-pre-wrap leading-relaxed">{{ streamingBuffer() }}</div>
            }
          </article>
        }
      </section>

      <!-- Composer -->
      <form (ngSubmit)="submitPrompt()" class="glass-panel rounded-2xl p-4 space-y-3">
        <label for="chat-prompt-input" class="block text-xs font-medium text-slate-600 dark:text-slate-300">
          Prompt for {{ mode() === 'single' ? selectedSingleProviderName() : 'Selected Parallel Models' }}
        </label>
        <textarea
          id="chat-prompt-input"
          name="prompt"
          rows="3"
          [(ngModel)]="promptText"
          placeholder="Ask Gemini to draft a microservice architecture, or query multiple providers in parallel..."
          class="w-full rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-white/10 p-3 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
        ></textarea>

        @if (errorNotice()) {
          <p class="text-xs text-rose-600 dark:text-rose-400">{{ errorNotice() }}</p>
        }

        <div class="flex flex-wrap items-center justify-between gap-3">
          <span class="text-xs text-slate-500 dark:text-slate-400">
            Real backend calls only · No simulated outputs
          </span>
          <button
            type="submit"
            [disabled]="isSubmitting()"
            class="px-5 py-2 rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-950 text-sm font-medium hover:opacity-90 disabled:opacity-50 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
          >
            {{ isSubmitting() ? 'Running...' : mode() === 'single' ? 'Send & Stream' : 'Run Parallel Query' }}
          </button>
        </div>
      </form>
    </div>
  `,
})
export class MultiChatComponent {
  readonly state = inject(NewtStateService);
  private readonly api = inject(AiApiService);

  readonly mode = signal<'single' | 'parallel'>('single');
  readonly selectedSingleProvider = signal<ProviderId>('google');
  readonly includeProjectMemory = signal(true);
  readonly parallelSelection = signal<Record<ProviderId, boolean>>({
    openai: true,
    anthropic: true,
    google: true,
    deepseek: true,
  });

  promptText = '';
  readonly isSubmitting = signal(false);
  readonly streamingBuffer = signal('');
  readonly streamingLabel = signal('');
  readonly errorNotice = signal<string | null>(null);

  selectedSingleProviderName(): string {
    return this.selectedProviderObj().name;
  }

  selectedProviderObj() {
    return (
      this.state.providers().find((p) => p.id === this.selectedSingleProvider()) ??
      this.state.providers()[0]
    );
  }

  updateSelectedModelId(modelId: string): void {
    this.state.updateProviderConfig(this.selectedSingleProvider(), {modelId});
  }

  toggleParallelProvider(id: ProviderId): void {
    this.parallelSelection.update((sel) => ({...sel, [id]: !sel[id]}));
  }

  async submitPrompt(): Promise<void> {
    const raw = this.promptText.trim();
    if (!raw) {
      this.errorNotice.set('Please enter a prompt before sending.');
      return;
    }
    this.errorNotice.set(null);
    this.isSubmitting.set(true);

    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      sender: 'founder',
      senderLabel: 'Human Founder',
      mode: this.mode(),
      text: raw,
      timestamp: new Date().toISOString(),
    };
    this.state.chatMessages.update((list) => [...list, userMsg]);
    this.promptText = '';

    try {
      if (this.mode() === 'single') {
        const provider = this.state.providers().find((p) => p.id === this.selectedSingleProvider());
        if (!provider) throw new Error('Provider not found.');
        const promptToSend = this.includeProjectMemory()
          ? this.state.buildAuthorizedPromptForProvider(provider.id, raw)
          : raw;

        if (provider.streamingEnabled && provider.capabilities.streaming) {
          this.streamingLabel.set(`${provider.name} (${provider.modelId})`);
          this.streamingBuffer.set('');
          let thinkingAcc = '';

          const finalRes = await this.api.streamSingle(
            {
              provider,
              prompt: promptToSend,
              systemInstruction: `You are ${provider.name} (${provider.roleTitle}) collaborating in PROJECT NEWT.`,
            },
            (delta) => this.streamingBuffer.update((b) => b + delta),
            (think) => (thinkingAcc += think),
          );

          this.streamingBuffer.set('');
          this.appendProviderResponse(finalRes, 'single', thinkingAcc || finalRes.thinkingSummary);
        } else {
          const res = await this.api.generateSingle({
            provider,
            prompt: promptToSend,
            systemInstruction: `You are ${provider.name} (${provider.roleTitle}) collaborating in PROJECT NEWT.`,
          });
          this.appendProviderResponse(res, 'single');
        }
      } else {
        const selected = this.state
          .providers()
          .filter((p) => this.parallelSelection()[p.id]);
        const contextByProvider: Partial<Record<ProviderId, string>> = {};
        if (this.includeProjectMemory()) {
          for (const p of selected) {
            contextByProvider[p.id] = this.state.buildAuthorizedPromptForProvider(p.id, raw);
          }
        }
        const results = await this.api.runParallel({
          prompt: raw,
          participants: selected,
          contextByProvider,
        });
        for (const r of results) {
          this.appendProviderResponse(r, 'parallel');
        }
      }
    } catch (error) {
      this.streamingBuffer.set('');
      this.errorNotice.set(error instanceof Error ? error.message : 'Request failed.');
    } finally {
      this.isSubmitting.set(false);
    }
  }

  private appendProviderResponse(
    res: ProviderResponse,
    mode: 'single' | 'parallel',
    thinkingOverride?: string,
  ): void {
    this.state.recordProviderOutcome(res, mode);
    const providerMeta = this.state.providers().find((p) => p.id === res.providerId);
    const msg: ChatMessage = {
      id: `ai_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      sender: res.providerId,
      senderLabel: providerMeta?.name ?? res.providerId,
      modelId: res.modelId,
      mode,
      text: res.text,
      thinkingSummary: thinkingOverride || res.thinkingSummary,
      errorMessage: res.ok ? undefined : res.errorMessage,
      timestamp: new Date().toISOString(),
      tokens: res.promptTokens + res.completionTokens,
      costUsd: res.estimatedCostUsd,
    };
    this.state.chatMessages.update((list) => [...list, msg]);
  }

  async saveMessageToMemory(msg: ChatMessage): Promise<void> {
    await this.state.addMemoryEntry({
      category: 'contribution',
      title: `${msg.senderLabel} · Chat Contribution`,
      content: msg.text,
      providerId: msg.sender === 'system' ? 'founder' : msg.sender,
      approvedByFounder: true,
    });
  }
}
