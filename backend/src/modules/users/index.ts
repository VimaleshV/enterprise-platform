import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { db, fromJson } from '../../core/db.js';
import { audit } from '../../core/audit.js';
import { NotFound } from '../../core/errors.js';
import { requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import type { AppModule } from '../../core/module.js';

const router = Router();
const manage = requirePermission('users:manage');

router.get('/', manage, async (_req, res) => {
  const rows = await db('users')
    .leftJoin('user_roles', 'users.id', 'user_roles.user_id')
    .leftJoin('roles', 'roles.id', 'user_roles.role_id')
    .groupBy('users.id')
    .select('users.id', 'users.email', 'users.name', 'users.is_active', 'users.created_at',
      db.raw('GROUP_CONCAT(roles.name ORDER BY roles.name) as roles'))
    .orderBy('users.created_at');
  const users = rows.map((u: any) => ({ ...u, roles: u.roles ? String(u.roles).split(',') : [] }));
  res.json({ data: users });
});

router.get('/roles', manage, async (_req, res) => {
  const roles = await db('roles').orderBy('id');
  res.json({ data: roles.map((r: any) => ({ ...r, permissions: fromJson<string[]>(r.permissions, []) })) });
});

const createUser = z.object({
  email: z.email(),
  name: z.string().min(1),
  password: z.string().min(8),
  roles: z.array(z.string()).min(1),
});

router.post('/', manage, validate(createUser), async (req, res) => {
  const { email, name, password, roles } = req.body as z.infer<typeof createUser>;
  const user = await db.transaction(async (trx) => {
    const u = { id: randomUUID(), email: email.toLowerCase(), name };
    await trx('users').insert({ ...u, password_hash: await bcrypt.hash(password, 10) });
    const roleRows = await trx('roles').whereIn('name', roles).select('id');
    if (roleRows.length) await trx('user_roles').insert(roleRows.map((r) => ({ user_id: u.id, role_id: r.id })));
    return u;
  });
  await audit(req.user!.id, 'create', 'users', user.id);
  res.status(201).json(user);
});

router.patch('/:id/roles', manage, validate(z.object({ roles: z.array(z.string()) })), async (req, res) => {
  const id = String(req.params.id);
  const exists = await db('users').where({ id }).first();
  if (!exists) throw NotFound('User');
  await db.transaction(async (trx) => {
    await trx('user_roles').where({ user_id: id }).del();
    const roleRows = await trx('roles').whereIn('name', req.body.roles).select('id');
    if (roleRows.length) await trx('user_roles').insert(roleRows.map((r) => ({ user_id: id, role_id: r.id })));
  });
  await audit(req.user!.id, 'update_roles', 'users', id, { roles: req.body.roles });
  res.json({ ok: true });
});

router.get('/audit-logs', manage, async (_req, res) => {
  const logs = await db('audit_logs').orderBy('id', 'desc').limit(100);
  res.json({ data: logs.map((l: any) => ({ ...l, meta: fromJson(l.meta, {}) })) });
});

export const usersModule: AppModule = { name: 'users', basePath: '/users', router };
