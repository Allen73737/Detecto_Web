// Anonymous session + local history. Nothing here identifies the user: the session token is a
// random value that lets the gateway associate scans/cases with this browser only.

const SESSION_KEY = 'detecto.session';
const HISTORY_KEY = 'detecto.history';
const MAX_HISTORY = 100;

function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage unavailable (private mode): history simply isn't kept */
  }
}

function randomToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

let memorySession: string | null = null;

export function getSessionToken(): string {
  const existing = safeGet(SESSION_KEY) ?? memorySession;
  if (existing) return existing;
  const token = randomToken();
  memorySession = token;
  safeSet(SESSION_KEY, token);
  return token;
}

export interface HistoryEntry {
  reportId: string;
  scanId: string;
  createdAt: string;
  expiresAt: string;
  verdict: string;
  riskScore: number | null;
  category: string;
  label: string;
}

export function readHistory(): HistoryEntry[] {
  try {
    const raw = safeGet(HISTORY_KEY);
    const parsed = raw ? (JSON.parse(raw) as HistoryEntry[]) : [];
    const now = Date.now();
    return parsed.filter((h) => new Date(h.expiresAt).getTime() > now);
  } catch {
    return [];
  }
}

export function addHistory(entry: HistoryEntry) {
  const list = [entry, ...readHistory().filter((h) => h.reportId !== entry.reportId)];
  safeSet(HISTORY_KEY, JSON.stringify(list.slice(0, MAX_HISTORY)));
}

export function removeHistory(reportId: string) {
  safeSet(HISTORY_KEY, JSON.stringify(readHistory().filter((h) => h.reportId !== reportId)));
}

export function clearHistory() {
  try {
    localStorage.removeItem(HISTORY_KEY);
  } catch {
    /* ignore */
  }
}
