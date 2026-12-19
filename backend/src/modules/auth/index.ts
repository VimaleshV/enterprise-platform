import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { authenticate } from '../../middleware/auth.js';
import * as auth from './auth.service.js';

// Auth routes are public (except /me), so they are mounted outside the module registry.
export const authRouter = Router();

const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false });

authRouter.post(
  '/login',
  loginLimiter,
  validate(z.object({ email: z.email(), password: z.string().min(1) })),
  async (req, res) => {
    res.json(await auth.login(req.body.email, req.body.password));
  },
);

authRouter.post('/refresh', validate(z.object({ refreshToken: z.string() })), async (req, res) => {
  res.json(await auth.refresh(req.body.refreshToken));
});

authRouter.get('/me', authenticate, async (req, res) => {
  res.json(await auth.loadAuthUser(req.user!.id));
});
