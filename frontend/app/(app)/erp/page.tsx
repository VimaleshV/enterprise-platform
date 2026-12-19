'use client';

import { can, post } from '@/lib/api';
import { Resource, ActionButtons } from '@/components/Resource';
import { useUser } from '@/components/AuthContext';

type Employee = { id: string; name: string; email: string; department: string; joined_on: string };
type Product = { id: string; sku: string; name: string; stock: number; unit_price: string };

export default function ErpPage() {
  const user = useUser();
  return (
    <>
      <h1 style={{ marginTop: 0 }}>ERP</h1>
      <Resource<Employee>
        title="Employees"
        endpoint="/erp/employees"
        writePermission="erp:write"
        fields={[
          { name: 'name', label: 'Name', required: true },
          { name: 'email', label: 'Email', type: 'email', required: true },
          { name: 'department', label: 'Department', required: true },
        ]}
        columns={[
          { key: 'name', label: 'Name' },
          { key: 'email', label: 'Email' },
          { key: 'department', label: 'Department' },
          { key: 'joined_on', label: 'Joined', render: (e) => String(e.joined_on).slice(0, 10) },
        ]}
      />
      <Resource<Product>
        title="Inventory"
        endpoint="/erp/products"
        writePermission="erp:write"
        fields={[
          { name: 'sku', label: 'SKU', required: true },
          { name: 'name', label: 'Product name', required: true },
          { name: 'stock', label: 'Opening stock', type: 'number' },
          { name: 'unit_price', label: 'Unit price', type: 'number', required: true },
        ]}
        columns={[
          { key: 'sku', label: 'SKU' },
          { key: 'name', label: 'Name' },
          { key: 'stock', label: 'Stock' },
          { key: 'unit_price', label: 'Price', render: (p) => `₹${Number(p.unit_price).toLocaleString('en-IN')}` },
          {
            key: 'actions', label: 'Stock',
            render: (p, reload) =>
              can(user, 'erp:write') ? (
                <ActionButtons onDone={reload} actions={[
                  { label: '+10', run: () => post(`/erp/products/${p.id}/stock`, { change: 10, reason: 'restock' }) },
                  { label: '-1', run: () => post(`/erp/products/${p.id}/stock`, { change: -1, reason: 'sale' }) },
                ]} />
              ) : null,
          },
        ]}
      />
    </>
  );
}
