import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../../config/env.js';
import { db, fromJson } from '../../core/db.js';
import { Unauthorized } from '../../core/errors.js';
import type { AuthUser } from '../../middleware/auth.js';

async function loadAuthUser(userId: string): Promise<AuthUser & { name: string }> {
  const user = await db('users').where({ id: userId, is_active: true }).first();
  if (!user) throw Unauthorized('User not found or inactive');
  const roles = await db('roles')
    .join('user_roles', 'roles.id', 'user_roles.role_id')
    .where('user_roles.user_id', userId)
    .select('roles.name', 'roles.permissions');
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    roles: roles.map((r) => r.name),
    permissions: [...new Set(roles.flatMap((r) => fromJson<string[]>(r.permissions, [])))],
  };
}

function issueTokens(user: AuthUser) {
  const payload: AuthUser = { id: user.id, email: user.email, roles: user.roles, permissions: user.permissions };
  return {
    accessToken: jwt.sign(payload, env.JWT_ACCESS_SECRET, { expiresIn: '15m' }),
    refreshToken: jwt.sign({ sub: user.id }, env.JWT_REFRESH_SECRET, { expiresIn: '7d' }),
  };
}

export async function login(email: string, password: string) {
  const row = await db('users').where({ email: email.toLowerCase() }).first();
  // Same error for wrong email and wrong password: don't reveal which emails exist.
  if (!row || !row.is_active || !(await bcrypt.compare(password, row.password_hash))) {
    throw Unauthorized('Invalid email or password');
  }
  const user = await loadAuthUser(row.id);
  return { user, ...issueTokens(user) };
}

export async function refresh(refreshToken: string) {
  let sub: string;
  try {
    sub = (jwt.verify(refreshToken, env.JWT_REFRESH_SECRET) as { sub: string }).sub;
  } catch {
    throw Unauthorized('Invalid refresh token');
  }
  // Reload roles so permission changes take effect on next refresh.
  const user = await loadAuthUser(sub);
  return { user, ...issueTokens(user) };
}

export { loadAuthUser };
