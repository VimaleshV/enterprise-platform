'use client';

import { can, post } from '@/lib/api';
import { Resource, ActionButtons } from '@/components/Resource';
import { useUser } from '@/components/AuthContext';

type Invoice = { id: string; number: string; customer_name: string; amount: string; status: string; due_date: string };

const next: Record<string, string[]> = { draft: ['sent', 'void'], sent: ['paid', 'void'], paid: [], void: [] };

export default function FinancePage() {
  const user = useUser();
  return (
    <>
      <h1 style={{ marginTop: 0 }}>Finance</h1>
      <Resource<Invoice>
        title="Invoices"
        endpoint="/finance/invoices"
        writePermission="finance:write"
        columns={[
          { key: 'number', label: 'Number' },
          { key: 'customer_name', label: 'Customer' },
          { key: 'amount', label: 'Amount', render: (i) => `₹${Number(i.amount).toLocaleString('en-IN')}` },
          { key: 'due_date', label: 'Due', render: (i) => (i.due_date ? String(i.due_date).slice(0, 10) : '') },
          { key: 'status', label: 'Status', render: (i) => <span className="badge">{i.status}</span> },
          {
            key: 'actions', label: 'Actions',
            render: (i, reload) =>
              can(user, 'finance:write') ? (
                <ActionButtons onDone={reload}
                  actions={next[i.status].map((s) => ({ label: s, run: () => post(`/finance/invoices/${i.id}/status`, { status: s }) }))} />
              ) : null,
          },
        ]}
      />
      <p className="muted">Invoices are created automatically when a CRM deal is won.</p>
    </>
  );
}
