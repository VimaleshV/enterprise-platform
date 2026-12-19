import { Router } from 'express';
import { z } from 'zod';
import { db, insertIgnore, insertRow, updateRow } from '../../core/db.js';
import { bus } from '../../core/events.js';
import { audit } from '../../core/audit.js';
import { BadRequest, NotFound } from '../../core/errors.js';
import { requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { logger } from '../../core/logger.js';
import type { AppModule } from '../../core/module.js';

const router = Router();

function invoiceNumber() {
  const d = new Date();
  return `INV-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
}

router.get('/invoices', requirePermission('finance:read'), async (req, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status : undefined;
  const data = await db('fin_invoices').modify((q) => { if (status) q.where({ status }); }).orderBy('created_at', 'desc').limit(100);
  res.json({ data });
});

router.get('/summary', requirePermission('finance:read'), async (_req, res) => {
  const rows = await db('fin_invoices').select('status').sum({ total: 'amount' }).count({ count: '*' }).groupBy('status');
  res.json({ data: rows });
});

const invoiceSchema = z.object({
  customer_id: z.uuid(),
  customer_name: z.string().min(1),
  amount: z.number().positive(),
  due_date: z.iso.date().optional(),
});

router.post('/invoices', requirePermission('finance:write'), validate(invoiceSchema), async (req, res) => {
  const inv = await insertRow(db, 'fin_invoices', { ...req.body, number: invoiceNumber(), created_by: req.user!.id });
  await audit(req.user!.id, 'create', 'fin_invoices', inv.id);
  res.status(201).json(inv);
});

// draft -> sent -> paid. void allowed from draft/sent.
const transitions: Record<string, string[]> = { draft: ['sent', 'void'], sent: ['paid', 'void'], paid: [], void: [] };

router.post(
  '/invoices/:id/status',
  requirePermission('finance:write'),
  validate(z.object({ status: z.enum(['sent', 'paid', 'void']) })),
  async (req, res) => {
    const inv = await db('fin_invoices').where({ id: req.params.id }).first();
    if (!inv) throw NotFound('Invoice');
    if (!transitions[inv.status].includes(req.body.status)) throw BadRequest(`Cannot move invoice from ${inv.status} to ${req.body.status}`);
    const updated = await updateRow(db, 'fin_invoices', inv.id, { status: req.body.status, updated_at: db.fn.now() });
    await audit(req.user!.id, 'status_change', 'fin_invoices', inv.id, { from: inv.status, to: req.body.status });
    if (updated.status === 'paid') bus.emit('finance.invoice.paid', { invoiceId: inv.id, amount: Number(inv.amount), userId: req.user!.id });
    res.json(updated);
  },
);

// Cross-module reaction: a won deal in CRM becomes a draft invoice here.
function registerEvents() {
  bus.on('crm.deal.won', async (e) => {
    const due = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString().slice(0, 10);
    // INSERT IGNORE on the unique deal_id makes this idempotent if the event is delivered twice.
    const id = await insertIgnore(db, 'fin_invoices', {
      number: invoiceNumber(), customer_id: e.customerId, customer_name: e.customerName, deal_id: e.dealId, amount: e.amount, due_date: due, created_by: e.userId,
    });
    if (id) {
      await audit(e.userId, 'auto_create_from_deal', 'fin_invoices', id, { dealId: e.dealId });
      logger.info({ dealId: e.dealId }, 'draft invoice created from won deal');
    }
  });
}

export const financeModule: AppModule = { name: 'finance', basePath: '/finance', router, registerEvents };
