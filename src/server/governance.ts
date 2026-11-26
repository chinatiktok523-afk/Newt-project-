import {getApp, getApps, initializeApp} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import type {Request} from 'express';
import firebaseConfig from '../../firebase-applet-config.json';
import {checkSpendingAndRateLimit} from '../shared/newt-logic';
import {GovernanceSettings, ProviderId} from '../shared/newt-types';

let authInitialized = false;

function getFirebaseAdminAuth() {
  if (
    !firebaseConfig?.projectId ||
    firebaseConfig.projectId === 'remixed-project-id'
  ) {
    return null;
  }
  if (!authInitialized) {
    const app = getApps().length
      ? getApp()
      : initializeApp({projectId: firebaseConfig.projectId});
    authInitialized = true;
    return getAuth(app);
  }
  return getAuth(getApp());
}

export interface CallerIdentity {
  key: string;
  uid: string | null;
  email: string | null;
  authenticated: boolean;
}

export async function resolveCallerIdentity(req: Request): Promise<CallerIdentity> {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    const adminAuth = getFirebaseAdminAuth();
    if (!adminAuth) {
      throw new Error('Firebase Auth verifier is not configured.');
    }
    const decoded = await adminAuth.verifyIdToken(token);
    return {
      key: `uid:${decoded.uid}`,
      uid: decoded.uid,
      email: decoded.email ?? null,
      authenticated: true,
    };
  }
  const ip = req.ip || req.socket.remoteAddress || 'local';
  return {
    key: `ip:${ip}`,
    uid: null,
    email: null,
    authenticated: false,
  };
}

interface CallerGovernanceState {
  governance: GovernanceSettings;
  enabledProviders: Record<ProviderId, boolean>;
  timestampsMs: number[];
  spentUsd: number;
}

const callerStore = new Map<string, CallerGovernanceState>();

function getOrCreateCallerState(callerKey: string): CallerGovernanceState {
  let state = callerStore.get(callerKey);
  if (!state) {
    state = {
      governance: {
        spendingLimitUsd: 25,
        rateLimitPerMinute: 30,
        theme: 'dark',
      },
      enabledProviders: {
        openai: true,
        anthropic: true,
        google: true,
        deepseek: true,
      },
      timestampsMs: [],
      spentUsd: 0,
    };
    callerStore.set(callerKey, state);
  }
  return state;
}

export function getCallerGovernance(callerKey: string): CallerGovernanceState {
  return getOrCreateCallerState(callerKey);
}

export function updateCallerGovernance(
  callerKey: string,
  updates: Partial<GovernanceSettings> & {enabledProviders?: Partial<Record<ProviderId, boolean>>},
): CallerGovernanceState {
  const state = getOrCreateCallerState(callerKey);
  if (typeof updates.spendingLimitUsd === 'number' && updates.spendingLimitUsd >= 0 && updates.spendingLimitUsd <= 100000) {
    state.governance.spendingLimitUsd = updates.spendingLimitUsd;
  }
  if (typeof updates.rateLimitPerMinute === 'number' && updates.rateLimitPerMinute >= 1 && updates.rateLimitPerMinute <= 600) {
    state.governance.rateLimitPerMinute = Math.floor(updates.rateLimitPerMinute);
  }
  if (updates.theme === 'dark' || updates.theme === 'light') {
    state.governance.theme = updates.theme;
  }
  if (updates.enabledProviders) {
    for (const pid of ['openai', 'anthropic', 'google', 'deepseek'] as ProviderId[]) {
      if (typeof updates.enabledProviders[pid] === 'boolean') {
        state.enabledProviders[pid] = updates.enabledProviders[pid] as boolean;
      }
    }
  }
  return state;
}

export function enforceLimitsAndRecordRequest(callerKey: string): {allowed: boolean; reason?: string} {
  const state = getOrCreateCallerState(callerKey);
  const now = Date.now();
  state.timestampsMs = state.timestampsMs.filter((t) => t >= now - 60_000);
  const check = checkSpendingAndRateLimit(
    state.governance,
    state.timestampsMs,
    state.spentUsd,
    now,
  );
  if (!check.allowed) {
    return check;
  }
  state.timestampsMs.push(now);
  return {allowed: true};
}

export function recordCallerSpend(callerKey: string, costUsd: number): void {
  const state = getOrCreateCallerState(callerKey);
  if (Number.isFinite(costUsd) && costUsd > 0) {
    state.spentUsd = Math.round((state.spentUsd + costUsd) * 1_000_000) / 1_000_000;
  }
}
