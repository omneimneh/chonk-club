// Talking to the Worker, and the sign-ins this device keeps.

export interface Session {
  token: string;
  groupId: string;
  groupName: string;
  emoji: string;
  username: string;
}

export interface Stats {
  startKg?: number | null;
  currentKg?: number | null;
  goalKg?: number | null;
  lostKg?: number | null;
  lostPct: number | null;
  goalProgress: number | null;
  weekChangeKg?: number | null;
  weekChangePct: number | null;
  streak: number;
  logs: number;
  lastLoggedOn: string | null;
}

export interface Member {
  id: string;
  username: string;
  isAdmin: boolean;
  avatarSeed: string;
  avatarSvg: string | null;
  sharesWeights: boolean;
  joinedAt: string;
  lastSeenAt: string;
  goalReached: boolean;
  stats: Stats;
}

export type Unit = 'kg' | 'lb';

export interface ClubState {
  today: string;
  group: { id: string; name: string; emoji: string; inviteCode: string; createdAt: string };
  me: { id: string; username: string; isAdmin: boolean; unit: Unit; startKg: number | null; goalKg: number | null; shareWeights: boolean; hasSecret: boolean };
  members: Member[];
  myWeighIns: { id: string; date: string; kg: number }[];
}

export interface Post {
  id: string;
  memberId: string | null;
  kind: 'text' | 'weighin' | 'join' | 'milestone' | 'avatar';
  body: string | null;
  meta: Record<string, any>;
  createdAt: string;
  reactions: Record<string, string[]>;
}

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T = Record<string, unknown>>(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  body?: unknown,
  token?: string,
): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (token) headers.authorization = `Bearer ${token}`;
  let res: Response;
  try {
    res = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new HttpError(0, 'No internet? The hamster powering our servers can’t reach you.');
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new HttpError(res.status, data.error ?? 'Something went wrong. Try again?');
  return data as T;
}

// --- Sessions on this device -----------------------------------------------------

const SESSIONS = 'chonk.sessions.v1';
const CURRENT = 'chonk.current.v1';

export function loadSessions(): Session[] {
  try {
    const list = JSON.parse(localStorage.getItem(SESSIONS) ?? '[]');
    return Array.isArray(list) ? list.filter((s) => s && typeof s.token === 'string' && typeof s.groupId === 'string') : [];
  } catch {
    return [];
  }
}

export function saveSessions(list: Session[]) {
  localStorage.setItem(SESSIONS, JSON.stringify(list));
}

export function loadCurrent(): string | null {
  return localStorage.getItem(CURRENT);
}

export function saveCurrent(groupId: string | null) {
  if (groupId) localStorage.setItem(CURRENT, groupId);
  else localStorage.removeItem(CURRENT);
}

export function localToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
