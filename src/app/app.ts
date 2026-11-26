import {CommonModule} from '@angular/common';
import {ChangeDetectionStrategy, Component, computed, inject} from '@angular/core';
import {AiTeamComponent} from './components/ai-team.component';
import {ApiManagementComponent} from './components/api-management.component';
import {CodeLabComponent} from './components/code-lab.component';
import {CollabRoomComponent} from './components/collab-room.component';
import {ModelSettingsComponent} from './components/model-settings.component';
import {MultiChatComponent} from './components/multi-chat.component';
import {NewtHomeComponent} from './components/newt-home.component';
import {ProjectWorkspaceComponent} from './components/project-workspace.component';
import {ResearchCenterComponent} from './components/research-center.component';
import {UsageCostsComponent} from './components/usage-costs.component';
import {FirebaseService} from './services/firebase.service';
import {NewtStateService} from './services/newt-state.service';
import {NavTabId} from '../shared/newt-types';

interface NavItem {
  id: NavTabId;
  label: string;
  icon: string;
}

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-root',
  imports: [
    CommonModule,
    NewtHomeComponent,
    AiTeamComponent,
    MultiChatComponent,
    CollabRoomComponent,
    ProjectWorkspaceComponent,
    CodeLabComponent,
    ResearchCenterComponent,
    ModelSettingsComponent,
    ApiManagementComponent,
    UsageCostsComponent,
  ],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  readonly state = inject(NewtStateService);
  readonly firebase = inject(FirebaseService);

  readonly navItems: NavItem[] = [
    {id: 'home', label: 'NEWT Home', icon: 'home'},
    {id: 'team', label: 'AI Team', icon: 'hub'},
    {id: 'chat', label: 'Multi-AI Chat', icon: 'forum'},
    {id: 'room', label: 'Collaboration Room', icon: 'workspaces'},
    {id: 'workspace', label: 'Project Workspace', icon: 'folder'},
    {id: 'codelab', label: 'Code Laboratory', icon: 'terminal'},
    {id: 'research', label: 'Research Center', icon: 'science'},
    {id: 'models', label: 'Model Settings', icon: 'tune'},
    {id: 'api', label: 'API Management', icon: 'vpn_key'},
    {id: 'usage', label: 'Usage and Costs', icon: 'insights'},
  ];

  readonly activeTabLabel = computed(
    () => this.navItems.find((i) => i.id === this.state.activeTab())?.label ?? 'NEWT Home',
  );

  async handleAuthAction(): Promise<void> {
    if (this.firebase.user()) {
      await this.firebase.signOutUser();
    } else {
      await this.firebase.signInWithGoogle();
    }
  }
}
