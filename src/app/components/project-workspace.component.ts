import {CommonModule} from '@angular/common';
import {ChangeDetectionStrategy, Component, computed, inject, signal} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {NewtStateService} from '../services/newt-state.service';
import {
  ALL_MEMORY_CATEGORIES,
  MEMORY_CATEGORY_LABELS,
  MemoryCategory,
} from '../../shared/newt-types';

@Component({
  selector: 'app-project-workspace',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-6">
      <header class="space-y-1">
        <h1 class="text-2xl font-semibold text-slate-900 dark:text-white">Project Workspace &amp; Shared Memory</h1>
        <p class="text-sm text-slate-600 dark:text-slate-300">
          Centralized project memory persisted in Firestore with strict founder-controlled sharing boundaries per AI provider.
        </p>
      </header>

      <!-- Project Metadata -->
      <section class="glass-panel rounded-2xl p-6 space-y-4">
        <h2 class="text-base font-semibold text-slate-900 dark:text-white">Active Project Mandate</h2>
        <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label for="proj-name-input" class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Project Name
            </label>
            <input
              id="proj-name-input"
              type="text"
              [(ngModel)]="projectName"
              class="w-full rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 px-3 py-2 text-sm text-slate-900 dark:text-white"
            />
          </div>
          <div class="md:col-span-2">
            <label for="proj-obj-input" class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Core Objective
            </label>
            <input
              id="proj-obj-input"
              type="text"
              [(ngModel)]="projectObjective"
              class="w-full rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 px-3 py-2 text-sm text-slate-900 dark:text-white"
            />
          </div>
        </div>
        <div class="flex justify-end">
          <button
            type="button"
            (click)="saveProjectHeader()"
            class="px-4 py-2 rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-950 text-xs font-medium hover:opacity-90 cursor-pointer whitespace-nowrap shrink-0"
          >
            Save Project Details
          </button>
        </div>
      </section>

      <!-- Per-Provider Context Sharing Matrix -->
      <section class="glass-panel rounded-2xl p-6 space-y-4">
        <div>
          <h2 class="text-base font-semibold text-slate-900 dark:text-white">Founder Context-Sharing Permissions</h2>
          <p class="text-xs text-slate-500 dark:text-slate-400">
            Choose exactly which Shared Project Memory categories are disclosed to each AI provider.
          </p>
        </div>

        <div class="overflow-x-auto">
          <table class="w-full text-left border-collapse text-xs">
            <thead>
              <tr class="border-b border-slate-200 dark:border-white/10 text-slate-500 dark:text-slate-400">
                <th class="py-2.5 pr-4 font-medium">Memory Category</th>
                @for (p of state.providers(); track p.id) {
                  <th class="py-2.5 px-3 font-medium text-center">{{ p.name }}</th>
                }
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-200/60 dark:divide-white/5">
              @for (cat of categories; track cat) {
                <tr class="hover:bg-slate-100/60 dark:hover:bg-white/5">
                  <td class="py-2.5 pr-4 font-medium text-slate-800 dark:text-slate-200">
                    {{ categoryLabels[cat] }}
                  </td>
                  @for (p of state.providers(); track p.id) {
                    <td class="py-2.5 px-3 text-center">
                      <input
                        type="checkbox"
                        [attr.aria-label]="'Share ' + categoryLabels[cat] + ' with ' + p.name"
                        [checked]="p.sharedMemoryCategories.includes(cat)"
                        (change)="state.toggleMemoryCategoryForProvider(p.id, cat)"
                        class="rounded cursor-pointer"
                      />
                    </td>
                  }
                </tr>
              }
            </tbody>
          </table>
        </div>
      </section>

      <!-- Add Memory Record + Filterable Ledger -->
      <section class="glass-panel rounded-2xl p-6 space-y-5">
        <div class="flex flex-wrap items-center justify-between gap-4">
          <h2 class="text-base font-semibold text-slate-900 dark:text-white">Shared Project Memory Records</h2>
          <div class="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter memory by category"
              [ngModel]="filterCategory()"
              (ngModelChange)="filterCategory.set($event)"
              class="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-100"
            >
              <option value="all">All Categories</option>
              @for (cat of categories; track cat) {
                <option [value]="cat">{{ categoryLabels[cat] }}</option>
              }
            </select>
            <input
              type="search"
              aria-label="Search shared project memory"
              [ngModel]="searchTerm()"
              (ngModelChange)="searchTerm.set($event)"
              placeholder="Search memory..."
              class="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-100"
            />
          </div>
        </div>

        <form (ngSubmit)="addRecord()" class="glass-surface rounded-xl p-4 grid grid-cols-1 md:grid-cols-12 gap-3">
          <div class="md:col-span-3">
            <label for="new-mem-cat" class="block text-xs text-slate-500 dark:text-slate-400 mb-1">Category</label>
            <select
              id="new-mem-cat"
              name="newCategory"
              [(ngModel)]="newCategory"
              class="w-full rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 px-2.5 py-2 text-xs text-slate-900 dark:text-white"
            >
              @for (cat of categories; track cat) {
                <option [value]="cat">{{ categoryLabels[cat] }}</option>
              }
            </select>
          </div>
          <div class="md:col-span-5">
            <label for="new-mem-title" class="block text-xs text-slate-500 dark:text-slate-400 mb-1">Title</label>
            <input
              id="new-mem-title"
              name="newTitle"
              type="text"
              [(ngModel)]="newTitle"
              placeholder="e.g., Auth boundary decision"
              class="w-full rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 px-2.5 py-2 text-xs text-slate-900 dark:text-white"
            />
          </div>
          <div class="md:col-span-4 flex items-end justify-end">
            <button
              type="submit"
              class="w-full md:w-auto px-4 py-2 rounded-lg bg-slate-900 text-white dark:bg-white dark:text-slate-950 text-xs font-medium hover:opacity-90 cursor-pointer whitespace-nowrap shrink-0"
            >
              Add Memory Record
            </button>
          </div>
          <div class="md:col-span-12">
            <label for="new-mem-content" class="block text-xs text-slate-500 dark:text-slate-400 mb-1">Content</label>
            <textarea
              id="new-mem-content"
              name="newContent"
              rows="2"
              [(ngModel)]="newContent"
              placeholder="Detailed record content..."
              class="w-full rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 p-2.5 text-xs text-slate-900 dark:text-white"
            ></textarea>
          </div>
        </form>

        <div class="divide-y divide-slate-200/70 dark:divide-white/10">
          @for (entry of filteredEntries(); track entry.id) {
            <article class="py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div class="space-y-1 min-w-0">
                <div class="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span class="font-medium text-sky-600 dark:text-sky-400">{{ categoryLabels[entry.category] }}</span>
                  <span aria-hidden="true">·</span>
                  <span>By {{ entry.providerId }}</span>
                  <span aria-hidden="true">·</span>
                  <span [class]="entry.approvedByFounder ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'">
                    {{ entry.approvedByFounder ? 'Founder Approved' : 'Draft' }}
                  </span>
                </div>
                <h3 class="text-sm font-semibold text-slate-900 dark:text-white">{{ entry.title }}</h3>
                <p class="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">{{ entry.content }}</p>
              </div>
              <div class="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  (click)="state.toggleMemoryApproval(entry.id)"
                  class="px-2.5 py-1 rounded-lg bg-white/90 dark:bg-white/5 border border-slate-300 dark:border-white/10 text-xs text-slate-900 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer whitespace-nowrap"
                >
                  {{ entry.approvedByFounder ? 'Revoke' : 'Approve' }}
                </button>
                <button
                  type="button"
                  [attr.aria-label]="'Delete ' + entry.title"
                  (click)="state.deleteMemoryEntry(entry.id)"
                  class="px-2.5 py-1 rounded-lg text-xs text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer whitespace-nowrap"
                >
                  Delete
                </button>
              </div>
            </article>
          } @empty {
            <p class="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
              No matching memory records found.
            </p>
          }
        </div>
      </section>
    </div>
  `,
})
export class ProjectWorkspaceComponent {
  readonly state = inject(NewtStateService);
  readonly categories = ALL_MEMORY_CATEGORIES;
  readonly categoryLabels = MEMORY_CATEGORY_LABELS;

  projectName = this.state.activeProject().name;
  projectObjective = this.state.activeProject().objective;

  readonly filterCategory = signal<string>('all');
  readonly searchTerm = signal('');

  newCategory: MemoryCategory = 'objective';
  newTitle = '';
  newContent = '';

  readonly filteredEntries = computed(() => {
    const cat = this.filterCategory();
    const q = this.searchTerm().trim().toLowerCase();
    return this.state.memoryEntries().filter((e) => {
      if (cat !== 'all' && e.category !== cat) return false;
      if (q && !e.title.toLowerCase().includes(q) && !e.content.toLowerCase().includes(q)) return false;
      return true;
    });
  });

  async saveProjectHeader(): Promise<void> {
    await this.state.updateProjectMeta(this.projectName, this.projectObjective);
  }

  async addRecord(): Promise<void> {
    if (!this.newTitle.trim() || !this.newContent.trim()) return;
    await this.state.addMemoryEntry({
      category: this.newCategory,
      title: this.newTitle,
      content: this.newContent,
      providerId: 'founder',
      approvedByFounder: true,
    });
    this.newTitle = '';
    this.newContent = '';
  }
}
