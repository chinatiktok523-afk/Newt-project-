import {isPlatformBrowser} from '@angular/common';
import {Injectable, PLATFORM_ID, inject, signal} from '@angular/core';
import {FirebaseApp, initializeApp} from 'firebase/app';
import {
  Auth,
  GoogleAuthProvider,
  User,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  Firestore,
  Unsubscribe,
  collection,
  deleteDoc,
  doc,
  getDocFromServer,
  getFirestore,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../../../firebase-applet-config.json';
import {
  BLUEPRINT_LIMITS,
  GovernanceSettings,
  MemoryEntry,
  UsageRecord,
  WorkspaceProject,
} from '../../shared/newt-types';
import {
  isValidFirestoreId,
  sanitizeTextForBlueprint,
} from '../../shared/newt-logic';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

@Injectable({providedIn: 'root'})
export class FirebaseService {
  private readonly platformId = inject(PLATFORM_ID);
  private app: FirebaseApp | null = null;
  private db: Firestore | null = null;
  private auth: Auth | null = null;

  readonly user = signal<User | null>(null);
  readonly authReady = signal(false);
  readonly connectionStatus = signal<'checking' | 'connected' | 'offline' | 'unconfigured'>('checking');
  readonly lastError = signal<string | null>(null);

  constructor() {
    if (isPlatformBrowser(this.platformId)) {
      this.init();
    } else {
      this.authReady.set(true);
      this.connectionStatus.set('connected');
    }
  }

  private init(): void {
    if (
      !firebaseConfig?.projectId ||
      firebaseConfig.projectId === 'remixed-project-id'
    ) {
      this.connectionStatus.set('unconfigured');
      this.authReady.set(true);
      return;
    }

    this.app = initializeApp(firebaseConfig);
    this.db = getFirestore(this.app, firebaseConfig.firestoreDatabaseId);
    this.auth = getAuth(this.app);

    onAuthStateChanged(this.auth, (u) => {
      this.user.set(u);
      this.authReady.set(true);
    });

    void this.testConnection();
  }

  private async testConnection(): Promise<void> {
    if (!this.db) return;
    try {
      await getDocFromServer(doc(this.db, 'test', 'connection'));
      this.connectionStatus.set('connected');
    } catch (error) {
      if (error instanceof Error && error.message.includes('the client is offline')) {
        this.connectionStatus.set('offline');
        console.error('Please check your Firebase configuration.');
      } else {
        // Permission denied on default-deny test doc confirms server reachability
        this.connectionStatus.set('connected');
      }
    }
  }

  handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
    const currentUser = this.auth?.currentUser;
    const errInfo: FirestoreErrorInfo = {
      error: error instanceof Error ? error.message : String(error),
      authInfo: {
        userId: currentUser?.uid,
        email: currentUser?.email,
        emailVerified: currentUser?.emailVerified,
        isAnonymous: currentUser?.isAnonymous,
        tenantId: currentUser?.tenantId,
        providerInfo:
          currentUser?.providerData?.map((p) => ({
            providerId: p.providerId,
            email: p.email,
          })) || [],
      },
      operationType,
      path,
    };
    const serialized = JSON.stringify(errInfo);
    console.error('Firestore Error: ', serialized);
    this.lastError.set(errInfo.error);
    throw new Error(serialized);
  }

  async signInWithGoogle(): Promise<void> {
    if (!this.auth) return;
    this.lastError.set(null);
    const provider = new GoogleAuthProvider();
    await signInWithPopup(this.auth, provider);
  }

  async signOutUser(): Promise<void> {
    if (!this.auth) return;
    await signOut(this.auth);
  }

  async getIdToken(): Promise<string | null> {
    if (!this.auth?.currentUser) return null;
    return this.auth.currentUser.getIdToken();
  }

  subscribeProjects(
    uid: string,
    onData: (projects: WorkspaceProject[]) => void,
  ): Unsubscribe {
    if (!this.db || !isValidFirestoreId(uid)) return () => undefined;
    const path = 'projects';
    const q = query(collection(this.db, path), where('ownerId', '==', uid));
    return onSnapshot(
      q,
      (snap) => {
        const list: WorkspaceProject[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            ownerId: String(data['ownerId'] ?? uid),
            name: String(data['name'] ?? 'PROJECT NEWT'),
            objective: String(data['objective'] ?? ''),
            activeLeadProvider: (data['activeLeadProvider'] ?? 'openai') as WorkspaceProject['activeLeadProvider'],
            createdAt: data['createdAt']?.toDate?.()?.toISOString?.() ?? new Date().toISOString(),
            updatedAt: data['updatedAt']?.toDate?.()?.toISOString?.() ?? new Date().toISOString(),
          };
        });
        onData(list);
      },
      (error) => {
        this.handleFirestoreError(error, OperationType.LIST, path);
      },
    );
  }

  async ensureDefaultProject(uid: string, project: WorkspaceProject): Promise<void> {
    if (!this.db || !isValidFirestoreId(project.id) || !isValidFirestoreId(uid)) return;
    const path = `projects/${project.id}`;
    try {
      await setDoc(doc(this.db, 'projects', project.id), {
        ownerId: uid,
        name: sanitizeTextForBlueprint(project.name, BLUEPRINT_LIMITS.PROJECT_NAME_MAX) || 'PROJECT NEWT',
        objective: sanitizeTextForBlueprint(project.objective, BLUEPRINT_LIMITS.OBJECTIVE_MAX) || 'Multi-AI collaboration platform',
        activeLeadProvider: project.activeLeadProvider,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      this.handleFirestoreError(error, OperationType.CREATE, path);
    }
  }

  async updateProject(projectId: string, name: string, objective: string): Promise<void> {
    if (!this.db || !isValidFirestoreId(projectId)) return;
    const path = `projects/${projectId}`;
    try {
      await updateDoc(doc(this.db, 'projects', projectId), {
        name: sanitizeTextForBlueprint(name, BLUEPRINT_LIMITS.PROJECT_NAME_MAX),
        objective: sanitizeTextForBlueprint(objective, BLUEPRINT_LIMITS.OBJECTIVE_MAX),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      this.handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  subscribeMemory(
    projectId: string,
    uid: string,
    onData: (entries: MemoryEntry[]) => void,
  ): Unsubscribe {
    if (!this.db || !isValidFirestoreId(projectId) || !isValidFirestoreId(uid)) {
      return () => undefined;
    }
    const path = `projects/${projectId}/memory`;
    const q = query(
      collection(this.db, path),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
    );
    return onSnapshot(
      q,
      (snap) => {
        const list: MemoryEntry[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            projectId,
            ownerId: String(data['ownerId'] ?? uid),
            category: data['category'] as MemoryEntry['category'],
            title: String(data['title'] ?? ''),
            content: String(data['content'] ?? ''),
            providerId: (data['providerId'] ?? 'founder') as MemoryEntry['providerId'],
            approvedByFounder: Boolean(data['approvedByFounder']),
            language: typeof data['language'] === 'string' ? data['language'] : undefined,
            versionTag: typeof data['versionTag'] === 'string' ? data['versionTag'] : undefined,
            createdAt: data['createdAt']?.toDate?.()?.toISOString?.() ?? new Date().toISOString(),
            updatedAt: data['updatedAt']?.toDate?.()?.toISOString?.() ?? new Date().toISOString(),
          };
        });
        onData(list);
      },
      (error) => {
        this.handleFirestoreError(error, OperationType.LIST, path);
      },
    );
  }

  async saveMemoryEntry(projectId: string, uid: string, entry: MemoryEntry): Promise<void> {
    if (!this.db || !isValidFirestoreId(projectId) || !isValidFirestoreId(entry.id)) return;
    const path = `projects/${projectId}/memory/${entry.id}`;
    try {
      const payload: Record<string, unknown> = {
        projectId,
        ownerId: uid,
        category: entry.category,
        title: sanitizeTextForBlueprint(entry.title, BLUEPRINT_LIMITS.MEMORY_TITLE_MAX) || 'Untitled',
        content: sanitizeTextForBlueprint(entry.content, BLUEPRINT_LIMITS.MEMORY_CONTENT_MAX) || '-',
        providerId: entry.providerId,
        approvedByFounder: entry.approvedByFounder,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (entry.language) {
        payload['language'] = sanitizeTextForBlueprint(entry.language, BLUEPRINT_LIMITS.LANGUAGE_MAX);
      }
      if (entry.versionTag) {
        payload['versionTag'] = sanitizeTextForBlueprint(entry.versionTag, BLUEPRINT_LIMITS.VERSION_TAG_MAX);
      }
      await setDoc(doc(this.db, 'projects', projectId, 'memory', entry.id), payload);
    } catch (error) {
      this.handleFirestoreError(error, OperationType.CREATE, path);
    }
  }

  async toggleMemoryApproval(projectId: string, entryId: string, approved: boolean): Promise<void> {
    if (!this.db || !isValidFirestoreId(projectId) || !isValidFirestoreId(entryId)) return;
    const path = `projects/${projectId}/memory/${entryId}`;
    try {
      await updateDoc(doc(this.db, 'projects', projectId, 'memory', entryId), {
        approvedByFounder: approved,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      this.handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  async deleteMemoryEntry(projectId: string, entryId: string): Promise<void> {
    if (!this.db || !isValidFirestoreId(projectId) || !isValidFirestoreId(entryId)) return;
    const path = `projects/${projectId}/memory/${entryId}`;
    try {
      await deleteDoc(doc(this.db, 'projects', projectId, 'memory', entryId));
    } catch (error) {
      this.handleFirestoreError(error, OperationType.DELETE, path);
    }
  }

  async saveGovernance(uid: string, settings: GovernanceSettings): Promise<void> {
    if (!this.db || !isValidFirestoreId(uid)) return;
    const path = `users/${uid}/governance/default`;
    try {
      await setDoc(doc(this.db, 'users', uid, 'governance', 'default'), {
        ownerId: uid,
        spendingLimitUsd: Math.min(BLUEPRINT_LIMITS.MAX_SPENDING_USD, Math.max(0, settings.spendingLimitUsd)),
        rateLimitPerMinute: Math.min(
          BLUEPRINT_LIMITS.MAX_RATE_PER_MIN,
          Math.max(1, Math.floor(settings.rateLimitPerMinute)),
        ),
        theme: settings.theme,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      this.handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  async recordUsage(uid: string, record: UsageRecord): Promise<void> {
    if (!this.db || !isValidFirestoreId(uid) || !isValidFirestoreId(record.id)) return;
    const path = `users/${uid}/usage/${record.id}`;
    try {
      await setDoc(doc(this.db, 'users', uid, 'usage', record.id), {
        ownerId: uid,
        providerId: record.providerId,
        modelId: sanitizeTextForBlueprint(record.modelId, BLUEPRINT_LIMITS.MODEL_ID_MAX) || 'unknown',
        mode: record.mode,
        promptTokens: Math.max(0, Math.floor(record.promptTokens)),
        completionTokens: Math.max(0, Math.floor(record.completionTokens)),
        estimatedCostUsd: Math.max(0, record.estimatedCostUsd),
        latencyMs: Math.max(0, Math.floor(record.latencyMs)),
        status: record.status,
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      this.handleFirestoreError(error, OperationType.CREATE, path);
    }
  }

  subscribeUsage(uid: string, onData: (records: UsageRecord[]) => void): Unsubscribe {
    if (!this.db || !isValidFirestoreId(uid)) return () => undefined;
    const path = `users/${uid}/usage`;
    const q = query(
      collection(this.db, path),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
    );
    return onSnapshot(
      q,
      (snap) => {
        const records: UsageRecord[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            providerId: data['providerId'] as UsageRecord['providerId'],
            modelId: String(data['modelId'] ?? ''),
            mode: data['mode'] as UsageRecord['mode'],
            promptTokens: Number(data['promptTokens'] ?? 0),
            completionTokens: Number(data['completionTokens'] ?? 0),
            estimatedCostUsd: Number(data['estimatedCostUsd'] ?? 0),
            latencyMs: Number(data['latencyMs'] ?? 0),
            status: data['status'] as UsageRecord['status'],
            createdAt: data['createdAt']?.toDate?.()?.toISOString?.() ?? new Date().toISOString(),
          };
        });
        onData(records);
      },
      (error) => {
        this.handleFirestoreError(error, OperationType.LIST, path);
      },
    );
  }
}
