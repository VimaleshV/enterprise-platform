import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { db } from '../core/db.js';

// Roles are data, not code: a new role or permission needs no deploy.
const roles: Record<string, string[]> = {
  admin: ['*'],
  sales: ['crm:*', 'finance:read'],
  hr: ['recruitment:*', 'erp:read'],
  finance: ['finance:*', 'crm:read'],
  operations: ['erp:*'],
};

const users = [
  { email: 'admin@demo.com', name: 'Admin', role: 'admin' },
  { email: 'sales@demo.com', name: 'Sam Sales', role: 'sales' },
  { email: 'hr@demo.com', name: 'Hema HR', role: 'hr' },
  { email: 'finance@demo.com', name: 'Faiz Finance', role: 'finance' },
  { email: 'ops@demo.com', name: 'Om Ops', role: 'operations' },
];

const passwordHash = await bcrypt.hash('Password@123', 10);

for (const [name, permissions] of Object.entries(roles)) {
  await db('roles').insert({ name, permissions: JSON.stringify(permissions) }).onConflict('name').merge();
}

for (const u of users) {
  await db('users')
    .insert({ id: randomUUID(), email: u.email, name: u.name, password_hash: passwordHash })
    .onConflict('email').merge(['name']);
  const user = await db('users').where({ email: u.email }).first('id');
  const role = await db('roles').where({ name: u.role }).first();
  await db('user_roles').insert({ user_id: user.id, role_id: role.id }).onConflict().ignore();
}

console.log('Seeded roles and users. Password for all demo users: Password@123');
await db.destroy();
