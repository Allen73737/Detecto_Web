import { useSyncExternalStore } from 'react';
import { setAuthToken } from '@/lib/api';

export interface AuthState {
  token: string;
  user: { id: string; email: string; role: string };
}

// Kept in sessionStorage (cleared when the tab closes). Only used for admin/developer pages;
// the public scanner never needs an account.
const KEY = 'detecto.auth';
let state: AuthState | null = (() => {
  try {
    const raw = sessionStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as AuthState) : null;
  } catch {
    return null;
  }
})();
setAuthToken(state?.token ?? null);
const listeners = new Set<() => void>();

export function setAuth(next: AuthState | null) {
  state = next;
  setAuthToken(next?.token ?? null);
  try {
    if (next) sessionStorage.setItem(KEY, JSON.stringify(next));
    else sessionStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
  listeners.forEach((l) => l());
}

export function useAuth(): AuthState | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}
