'use client';

import { useEffect, useState } from 'react';
import { api, can, post } from '@/lib/api';
import { Resource, ActionButtons } from '@/components/Resource';
import { useUser } from '@/components/AuthContext';

type Customer = { id: string; name: string; email: string; company: string };
type Deal = { id: string; title: string; amount: string; stage: string; customer_id: string };

export default function CrmPage() {
  const user = useUser();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    api<{ data: Customer[] }>('/crm/customers?limit=100').then((r) => setCustomers(r.data));
  }, [tick]);

  const nameOf = (id: string) => customers.find((c) => c.id === id)?.name ?? id.slice(0, 8);

  return (
    <>
      <h1 style={{ marginTop: 0 }}>CRM</h1>
      <Resource<Customer>
        title="Customers"
        endpoint="/crm/customers"
        writePermission="crm:write"
        onChange={() => setTick((t) => t + 1)}
        fields={[
          { name: 'name', label: 'Name', required: true },
          { name: 'email', label: 'Email', type: 'email' },
          { name: 'phone', label: 'Phone' },
          { name: 'company', label: 'Company' },
        ]}
        columns={[
          { key: 'name', label: 'Name' },
          { key: 'email', label: 'Email' },
          { key: 'company', label: 'Company' },
        ]}
      />
      <Resource<Deal>
        title="Deals pipeline"
        endpoint="/crm/deals"
        writePermission="crm:write"
        reloadKey={tick}
        fields={[
          { name: 'customer_id', label: 'Customer', type: 'select', required: true, options: customers.map((c) => ({ value: c.id, label: c.name })) },
          { name: 'title', label: 'Deal title', required: true },
          { name: 'amount', label: 'Amount', type: 'number', required: true },
        ]}
        columns={[
          { key: 'title', label: 'Deal' },
          { key: 'customer', label: 'Customer', render: (d) => nameOf(d.customer_id) },
          { key: 'amount', label: 'Amount', render: (d) => `₹${Number(d.amount).toLocaleString('en-IN')}` },
          { key: 'stage', label: 'Stage', render: (d) => <span className="badge">{d.stage}</span> },
          {
            key: 'actions', label: 'Move to',
            render: (d, reload) =>
              can(user, 'crm:write') && !['won', 'lost'].includes(d.stage) ? (
                <ActionButtons
                  onDone={reload}
                  actions={['qualified', 'proposal', 'won', 'lost']
                    .filter((s) => s !== d.stage)
                    .map((s) => ({ label: s, run: () => post(`/crm/deals/${d.id}/stage`, { stage: s }) }))}
                />
              ) : null,
          },
        ]}
      />
      <p className="muted">Marking a deal “won” automatically creates a draft invoice in Finance.</p>
    </>
  );
}
