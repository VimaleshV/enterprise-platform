import type { RequestHandler } from 'express';
import { z } from 'zod';
import { BadRequest } from '../core/errors.js';

// Validates and strips unknown fields from req.body.
export const validate =
  (schema: z.ZodType): RequestHandler =>
  (req, _res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) return next(BadRequest('Validation failed', z.flattenError(result.error).fieldErrors));
    req.body = result.data;
    next();
  };
