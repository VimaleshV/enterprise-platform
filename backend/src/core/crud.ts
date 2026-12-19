import { Router } from 'express';
import type { z } from 'zod';
import { db, insertRow, updateRow } from './db.js';
import { NotFound } from './errors.js';
import { audit } from './audit.js';
import { requirePermission } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

interface CrudOptions {
  table: string;
  module: string;                // permission prefix
  createSchema: z.ZodObject;
  searchColumns?: string[];      // columns used by ?q=
  router?: Router;               // add to an existing router
}

/**
 * Generic, permission-checked CRUD for simple entities.
 * Workflow actions (e.g. "mark deal won") are written as explicit routes
 * in each module, because they carry business rules.
 */
export function crudRoutes(path: string, opts: CrudOptions): Router {
  const r = opts.router ?? Router();
  const read = requirePermission(`${opts.module}:read`);
  const write = requirePermission(`${opts.module}:write`);
  const updateSchema = opts.createSchema.partial();

  r.get(path, read, async (req, res) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';

    const base = db(opts.table).modify((qb) => {
      if (q && opts.searchColumns?.length) {
        // LIKE is case-insensitive under MySQL's default utf8mb4 collation.
        qb.where((w) => opts.searchColumns!.forEach((c) => w.orWhere(c, 'like', `%${q}%`)));
      }
    });

    const [{ count }] = await base.clone().count<{ count: string }[]>('* as count');
    const data = await base.clone().orderBy('created_at', 'desc').limit(limit).offset((page - 1) * limit);
    res.json({ data, page, limit, total: Number(count) });
  });

  r.get(`${path}/:id`, read, async (req, res) => {
    const row = await db(opts.table).where({ id: req.params.id }).first();
    if (!row) throw NotFound();
    res.json(row);
  });

  r.post(path, write, validate(opts.createSchema), async (req, res) => {
    const row = await insertRow(db, opts.table, { ...req.body, created_by: req.user!.id });
    await audit(req.user!.id, 'create', opts.table, row.id);
    res.status(201).json(row);
  });

  r.patch(`${path}/:id`, write, validate(updateSchema), async (req, res) => {
    const row = await updateRow(db, opts.table, String(req.params.id), { ...req.body, updated_at: db.fn.now() });
    if (!row) throw NotFound();
    await audit(req.user!.id, 'update', opts.table, row.id, req.body);
    res.json(row);
  });

  r.delete(`${path}/:id`, write, async (req, res) => {
    const n = await db(opts.table).where({ id: req.params.id }).del();
    if (!n) throw NotFound();
    await audit(req.user!.id, 'delete', opts.table, String(req.params.id));
    res.status(204).end();
  });

  return r;
}
