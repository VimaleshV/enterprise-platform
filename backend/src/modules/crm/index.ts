import { Router } from 'express';
import { z } from 'zod';
import { db, updateRow } from '../../core/db.js';
import { bus } from '../../core/events.js';
import { audit } from '../../core/audit.js';
import { crudRoutes } from '../../core/crud.js';
import { BadRequest, NotFound } from '../../core/errors.js';
import { requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import type { AppModule } from '../../core/module.js';

const router = Router();

const customerSchema = z.object({
  name: z.string().min(1).max(200),
  email: z.email().optional(),
  phone: z.string().max(30).optional(),
  company: z.string().max(200).optional(),
});

const dealSchema = z.object({
  customer_id: z.uuid(),
  title: z.string().min(1).max(200),
  amount: z.number().nonnegative(),
});

crudRoutes('/customers', { router, table: 'crm_customers', module: 'crm', createSchema: customerSchema, searchColumns: ['name', 'email', 'company'] });
crudRoutes('/deals', { router, table: 'crm_deals', module: 'crm', createSchema: dealSchema, searchColumns: ['title'] });

// Workflow action: move a deal through the pipeline.
// Business rule: a won/lost deal is closed and cannot move again.
router.post(
  '/deals/:id/stage',
  requirePermission('crm:write'),
  validate(z.object({ stage: z.enum(['lead', 'qualified', 'proposal', 'won', 'lost']) })),
  async (req, res) => {
    const deal = await db('crm_deals').where({ id: req.params.id }).first();
    if (!deal) throw NotFound('Deal');
    if (['won', 'lost'].includes(deal.stage)) throw BadRequest(`Deal is already ${deal.stage}`);

    const updated = await updateRow(db, 'crm_deals', deal.id, { stage: req.body.stage, updated_at: db.fn.now() });
    await audit(req.user!.id, 'stage_change', 'crm_deals', deal.id, { from: deal.stage, to: req.body.stage });

    if (updated.stage === 'won') {
      const customer = await db('crm_customers').where({ id: deal.customer_id }).first();
      // CRM doesn't know Finance exists. It just announces what happened.
      bus.emit('crm.deal.won', {
        dealId: deal.id,
        customerId: deal.customer_id,
        customerName: customer.name,
        amount: Number(deal.amount),
        userId: req.user!.id,
      });
    }
    res.json(updated);
  },
);

export const crmModule: AppModule = { name: 'crm', basePath: '/crm', router };
