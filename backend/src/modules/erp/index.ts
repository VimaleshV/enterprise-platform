import { Router } from 'express';
import { z } from 'zod';
import { db, insertIgnore, updateRow } from '../../core/db.js';
import { bus } from '../../core/events.js';
import { audit } from '../../core/audit.js';
import { crudRoutes } from '../../core/crud.js';
import { BadRequest, NotFound } from '../../core/errors.js';
import { requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import type { AppModule } from '../../core/module.js';

const router = Router();

const employeeSchema = z.object({
  name: z.string().min(1),
  email: z.email(),
  department: z.string().min(1),
});

const productSchema = z.object({
  sku: z.string().min(1).max(50),
  name: z.string().min(1),
  stock: z.number().int().nonnegative().optional(),
  unit_price: z.number().nonnegative(),
});

crudRoutes('/employees', { router, table: 'erp_employees', module: 'erp', createSchema: employeeSchema, searchColumns: ['name', 'email', 'department'] });
crudRoutes('/products', { router, table: 'erp_products', module: 'erp', createSchema: productSchema, searchColumns: ['sku', 'name'] });

// Stock movement inside a transaction with a row lock: two users adjusting
// stock at the same time can't produce a wrong number or negative stock.
router.post(
  '/products/:id/stock',
  requirePermission('erp:write'),
  validate(z.object({ change: z.number().int(), reason: z.string().min(1) })),
  async (req, res) => {
    const updated = await db.transaction(async (trx): Promise<{ id: string }> => {
      const p = await trx('erp_products').where({ id: req.params.id }).forUpdate().first();
      if (!p) throw NotFound('Product');
      const next = p.stock + req.body.change;
      if (next < 0) throw BadRequest('Insufficient stock');
      return (await updateRow(trx, 'erp_products', p.id, { stock: next, updated_at: trx.fn.now() }))!;
    });
    await audit(req.user!.id, 'stock_change', 'erp_products', updated.id, req.body);
    res.json(updated);
  },
);

// Cross-module reaction: a hired candidate becomes an employee.
function registerEvents() {
  bus.on('recruitment.candidate.hired', async (e) => {
    // INSERT IGNORE on the unique candidate_id keeps this idempotent.
    const id = await insertIgnore(db, 'erp_employees', {
      name: e.name, email: e.email, department: e.department, candidate_id: e.candidateId, created_by: e.userId,
    });
    if (id) await audit(e.userId, 'auto_create_from_hire', 'erp_employees', id, { candidateId: e.candidateId });
  });
}

export const erpModule: AppModule = { name: 'erp', basePath: '/erp', router, registerEvents };
