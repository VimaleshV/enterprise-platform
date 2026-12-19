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

const jobSchema = z.object({
  title: z.string().min(1).max(200),
  department: z.string().min(1).max(100),
  status: z.enum(['open', 'closed']).optional(),
});

const candidateSchema = z.object({
  job_id: z.uuid(),
  name: z.string().min(1).max(200),
  email: z.email(),
});

crudRoutes('/jobs', { router, table: 'rec_jobs', module: 'recruitment', createSchema: jobSchema, searchColumns: ['title', 'department'] });
crudRoutes('/candidates', { router, table: 'rec_candidates', module: 'recruitment', createSchema: candidateSchema, searchColumns: ['name', 'email'] });

// Allowed pipeline transitions (a tiny state machine).
const transitions: Record<string, string[]> = {
  applied: ['interview', 'rejected'],
  interview: ['offer', 'rejected'],
  offer: ['hired', 'rejected'],
  hired: [],
  rejected: [],
};

router.post(
  '/candidates/:id/stage',
  requirePermission('recruitment:write'),
  validate(z.object({ stage: z.enum(['applied', 'interview', 'offer', 'hired', 'rejected']) })),
  async (req, res) => {
    const c = await db('rec_candidates').where({ id: req.params.id }).first();
    if (!c) throw NotFound('Candidate');
    if (!transitions[c.stage].includes(req.body.stage)) {
      throw BadRequest(`Cannot move candidate from ${c.stage} to ${req.body.stage}`);
    }
    const updated = await updateRow(db, 'rec_candidates', c.id, { stage: req.body.stage, updated_at: db.fn.now() });
    await audit(req.user!.id, 'stage_change', 'rec_candidates', c.id, { from: c.stage, to: req.body.stage });

    if (updated.stage === 'hired') {
      const job = await db('rec_jobs').where({ id: c.job_id }).first();
      bus.emit('recruitment.candidate.hired', {
        candidateId: c.id, name: c.name, email: c.email, department: job.department, userId: req.user!.id,
      });
    }
    res.json(updated);
  },
);

export const recruitmentModule: AppModule = { name: 'recruitment', basePath: '/recruitment', router };
