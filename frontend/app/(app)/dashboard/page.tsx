'use client';

import { useEffect, useState } from 'react';
import { api, can } from '@/lib/api';
import { useUser } from '@/components/AuthContext';

// Each tile is shown only if the user can read that module.
const tiles = [
  { label: 'Customers', endpoint: '/crm/customers', permission: 'crm:read' },
  { label: 'Deals', endpoint: '/crm/deals', permission: 'crm:read' },
  { label: 'Open jobs', endpoint: '/recruitment/jobs', permission: 'recruitment:read' },
  { label: 'Candidates', endpoint: '/recruitment/candidates', permission: 'recruitment:read' },
  { label: 'Employees', endpoint: '/erp/employees', permission: 'erp:read' },
  { label: 'Products', endpoint: '/erp/products', permission: 'erp:read' },
];

export default function Dashboard() {
  const user = useUser()!;
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [finance, setFinance] = useState<{ status: string; total: string; count: string }[]>([]);
  const visible = tiles.filter((t) => can(user, t.permission));

  useEffect(() => {
    visible.forEach((t) =>
      api<{ total: number }>(`${t.endpoint}?limit=1`).then((r) => setCounts((c) => ({ ...c, [t.label]: r.total }))),
    );
    if (can(user, 'finance:read')) api('/finance/summary').then((r) => setFinance(r.data));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      <h1 style={{ marginTop: 0 }}>Welcome, {user.name}</h1>
      <p className="muted">Roles: {user.roles.join(', ')} · Permissions: {user.permissions.join(', ')}</p>
      <div className="grid">
        {visible.map((t) => (
          <div className="card" key={t.label}>
            <div className="muted">{t.label}</div>
            <div className="stat">{counts[t.label] ?? '–'}</div>
          </div>
        ))}
        {finance.map((f) => (
          <div className="card" key={f.status}>
            <div className="muted">Invoices · {f.status}</div>
            <div className="stat">₹{Number(f.total).toLocaleString('en-IN')}</div>
            <div className="muted">{f.count} invoices</div>
          </div>
        ))}
      </div>
    </>
  );
}
