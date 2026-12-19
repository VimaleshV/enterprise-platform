'use client';

// Single place that talks to the backend. Adds the token, refreshes it on 401,
// and turns error responses into thrown Errors with the server's message.

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

export interface User {
  id: string;
  email: string;
  name: string;
  roles: string[];
  permissions: string[];
}

export const session = {
  get access() { return typeof window !== 'undefined' ? localStorage.getItem('access') : null; },
  get refresh() { return typeof window !== 'undefined' ? localStorage.getItem('refresh') : null; },
  get user(): User | null {
    if (typeof window === 'undefined') return null;
    const raw = localStorage.getItem('user');
    return raw ? JSON.parse(raw) : null;
  },
  save(data: { accessToken: string; refreshToken: string; user: User }) {
    localStorage.setItem('access', data.accessToken);
    localStorage.setItem('refresh', data.refreshToken);
    localStorage.setItem('user', JSON.stringify(data.user));
  },
  clear() {
    ['access', 'refresh', 'user'].forEach((k) => localStorage.removeItem(k));
  },
};

async function tryRefresh(): Promise<boolean> {
  if (!session.refresh) return false;
  const res = await fetch(`${API}/api/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken: session.refresh }),
  });
  if (!res.ok) return false;
  session.save(await res.json());
  return true;
}

export async function api<T = any>(path: string, options: RequestInit = {}, retry = true): Promise<T> {
  const res = await fetch(`${API}/api${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(session.access ? { Authorization: `Bearer ${session.access}` } : {}),
      ...options.headers,
    },
  });

  if (res.status === 401 && retry && !path.startsWith('/auth/')) {
    if (await tryRefresh()) return api<T>(path, options, false);
    session.clear();
    window.location.href = '/login';
  }
  if (res.status === 204) return undefined as T;

  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const details = body.details ? ': ' + Object.entries(body.details).map(([k, v]) => `${k} ${v}`).join(', ') : '';
    throw new Error((body.error ?? `Request failed (${res.status})`) + details);
  }
  return body as T;
}

export const post = <T = any>(path: string, data: unknown) => api<T>(path, { method: 'POST', body: JSON.stringify(data) });

export function can(user: User | null, permission: string) {
  if (!user) return false;
  const [mod] = permission.split(':');
  return user.permissions.some((p) => p === '*' || p === permission || p === `${mod}:*`);
}
