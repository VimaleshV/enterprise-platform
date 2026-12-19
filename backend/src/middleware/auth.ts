import type { RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { Forbidden, Unauthorized } from '../core/errors.js';

export interface AuthUser {
  id: string;
  email: string;
  roles: string[];
  permissions: string[];
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

// 1) Authentication: who are you? (verifies the JWT access token)
export const authenticate: RequestHandler = (req, _res, next) => {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return next(Unauthorized());
  try {
    req.user = jwt.verify(header.slice(7), env.JWT_ACCESS_SECRET) as AuthUser;
    next();
  } catch {
    next(Unauthorized('Invalid or expired token'));
  }
};

// Permission strings look like "crm:read". "*" = everything, "crm:*" = whole module.
export function hasPermission(user: AuthUser, needed: string): boolean {
  const [mod] = needed.split(':');
  return user.permissions.some((p) => p === '*' || p === needed || p === `${mod}:*`);
}

// 2) Authorization: are you allowed to do this?
export const requirePermission =
  (needed: string): RequestHandler =>
  (req, _res, next) => {
    if (!req.user) return next(Unauthorized());
    if (!hasPermission(req.user, needed)) return next(Forbidden());
    next();
  };
