'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { api, can, post } from '@/lib/api';
import { useUser } from './AuthContext';

export interface Field {
  name: string;
  label: string;
  type?: 'text' | 'email' | 'number' | 'date' | 'select';
  options?: { value: string; label: string }[];
  required?: boolean;
}

export interface Column<T> {
  key: string;
  label: string;
  render?: (row: T, reload: () => void) => ReactNode;
}

interface Props<T> {
  title: string;
  endpoint: string;          // e.g. '/crm/customers'
  writePermission: string;   // e.g. 'crm:write'
  columns: Column<T>[];
  fields?: Field[];          // omit to hide the create form
  reloadKey?: number;        // bump to force a refresh from outside
  onChange?: () => void;
}

// Reusable list + search + create form. Every module page is built from this.
export function Resource<T extends { id: string }>({ title, endpoint, writePermission, columns, fields, reloadKey, onChange }: Props<T>) {
  const user = useUser();
  const [rows, setRows] = useState<T[]>([]);
  const [q, setQ] = useState('');
  const [form, setForm] = useState<Record<string, string>>({});
  const [error, setError] = useState('');

  const load = useCallback(() => {
    api<{ data: T[] }>(`${endpoint}?q=${encodeURIComponent(q)}`)
      .then((r) => setRows(r.data))
      .catch((e) => setError(e.message));
  }, [endpoint, q]);

  useEffect(load, [load, reloadKey]);

  const reload = () => { load(); onChange?.(); };

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const body: Record<string, unknown> = {};
    for (const f of fields ?? []) {
      const v = form[f.name];
      if (v === undefined || v === '') continue;
      body[f.name] = f.type === 'number' ? Number(v) : v;
    }
    try {
      await post(endpoint, body);
      setForm({});
      reload();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="card">
      <h2>{title}</h2>
      {fields && can(user, writePermission) && (
        <form className="inline" onSubmit={create}>
          {fields.map((f) =>
            f.type === 'select' ? (
              <select key={f.name} value={form[f.name] ?? ''} required={f.required}
                onChange={(e) => setForm({ ...form, [f.name]: e.target.value })}>
                <option value="">{f.label}</option>
                {f.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            ) : (
              <input key={f.name} type={f.type ?? 'text'} placeholder={f.label} required={f.required}
                step={f.type === 'number' ? 'any' : undefined}
                value={form[f.name] ?? ''} onChange={(e) => setForm({ ...form, [f.name]: e.target.value })} />
            ),
          )}
          <button>Add</button>
        </form>
      )}
      <form className="inline" onSubmit={(e) => { e.preventDefault(); load(); }}>
        <input placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} />
      </form>
      {error && <p className="error">{error}</p>}
      <table>
        <thead><tr>{columns.map((c) => <th key={c.key}>{c.label}</th>)}</tr></thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              {columns.map((c) => (
                <td key={c.key}>{c.render ? c.render(row, reload) : String((row as any)[c.key] ?? '')}</td>
              ))}
            </tr>
          ))}
          {!rows.length && <tr><td colSpan={columns.length} className="muted">No records yet</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

// Small helper for workflow buttons (stage / status changes).
export function ActionButtons({ actions, onDone }: { actions: { label: string; run: () => Promise<unknown> }[]; onDone: () => void }) {
  const [err, setErr] = useState('');
  return (
    <span style={{ display: 'inline-flex', gap: 4, flexWrap: 'wrap' }}>
      {actions.map((a) => (
        <button key={a.label} className="small ghost" onClick={() => a.run().then(onDone).catch((e) => setErr(e.message))}>
          {a.label}
        </button>
      ))}
      {err && <span className="error">{err}</span>}
    </span>
  );
}
