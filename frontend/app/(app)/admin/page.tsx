'use client';

import { useEffect, useState } from 'react';
import { api, post } from '@/lib/api';

type U = { id: string; email: string; name: string; roles: string[]; is_active: boolean };
type Role = { id: number; name: string; permissions: string[] };

export default function AdminPage() {
  const [users, setUsers] = useState<U[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [form, setForm] = useState({ name: '', email: '', password: '', role: '' });
  const [error, setError] = useState('');

  const load = () => {
    api('/users').then((r) => setUsers(r.data));
    api('/users/roles').then((r) => setRoles(r.data));
  };
  useEffect(load, []);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await post('/users', { name: form.name, email: form.email, password: form.password, roles: [form.role] });
      setForm({ name: '', email: '', password: '', role: '' });
      load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function changeRole(id: string, role: string) {
    await api(`/users/${id}/roles`, { method: 'PATCH', body: JSON.stringify({ roles: [role] }) });
    load();
  }

  return (
    <>
      <h1 style={{ marginTop: 0 }}>Users & Roles</h1>
      <div className="card">
        <h2>Add user</h2>
        <form className="inline" onSubmit={create}>
          <input placeholder="Name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <input placeholder="Email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          <input placeholder="Password (min 8)" type="password" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          <select required value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
            <option value="">Role</option>
            {roles.map((r) => <option key={r.id} value={r.name}>{r.name}</option>)}
          </select>
          <button>Create</button>
        </form>
        {error && <p className="error">{error}</p>}
        <table>
          <thead><tr><th>Name</th><th>Email</th><th>Role</th></tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td>{u.name}</td>
                <td>{u.email}</td>
                <td>
                  <select value={u.roles[0] ?? ''} onChange={(e) => changeRole(u.id, e.target.value)}>
                    {roles.map((r) => <option key={r.id} value={r.name}>{r.name}</option>)}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="card">
        <h2>Roles & permissions</h2>
        <table>
          <tbody>
            {roles.map((r) => (
              <tr key={r.id}><td><b>{r.name}</b></td><td>{r.permissions.join(', ')}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
