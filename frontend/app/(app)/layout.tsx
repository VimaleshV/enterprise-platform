'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { api, can, session, type User } from '@/lib/api';
import { navModules } from '@/lib/modules';
import { AuthContext } from '@/components/AuthContext';

// Protected shell: checks the session, then shows only the modules this user may access.
export default function AppLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    if (!session.access) {
      router.replace('/login');
      return;
    }
    // Always confirm with the server; local data could be stale.
    api<User>('/auth/me').then(setUser).catch(() => router.replace('/login'));
  }, [router]);

  if (!user) return <p style={{ padding: 28 }}>Loading…</p>;

  const allowed = navModules.filter((m) => !m.permission || can(user, m.permission));
  const current = navModules.find((m) => pathname.startsWith(m.href));
  const blocked = current?.permission && !can(user, current.permission);

  return (
    <AuthContext.Provider value={user}>
      <div className="shell">
        <nav className="sidebar">
          <h1>Enterprise Platform</h1>
          {allowed.map((m) => (
            <Link key={m.key} href={m.href} className={pathname.startsWith(m.href) ? 'active' : ''}>
              {m.label}
            </Link>
          ))}
          <div className="who">
            {user.name}
            <br />
            {user.roles.join(', ')}
            <br />
            <button className="small ghost" style={{ marginTop: 8 }} onClick={() => { session.clear(); router.replace('/login'); }}>
              Log out
            </button>
          </div>
        </nav>
        <main className="main">{blocked ? <div className="card">You don’t have access to this module.</div> : children}</main>
      </div>
    </AuthContext.Provider>
  );
}
