import type { ErrorRequestHandler, RequestHandler } from 'express';
import { AppError } from '../core/errors.js';
import { logger } from '../core/logger.js';

export const notFoundHandler: RequestHandler = (_req, res) => {
  res.status(404).json({ error: 'Route not found' });
};

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof AppError) {
    return res.status(err.status).json({ error: err.message, details: err.details });
  }
  // MySQL constraint errors -> client errors instead of 500.
  // (Ids are CHAR(36), so a malformed id simply matches no row and becomes a 404.)
  if (err?.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Record already exists' });
  if (err?.code === 'ER_NO_REFERENCED_ROW_2') return res.status(400).json({ error: 'Referenced record does not exist' });
  if (err?.code === 'ER_ROW_IS_REFERENCED_2') return res.status(409).json({ error: 'Record is still referenced by other records' });
  if (err?.code === 'ER_DATA_TOO_LONG') return res.status(400).json({ error: 'Value too long' });

  logger.error({ err, path: req.path }, 'unhandled error');
  res.status(500).json({ error: 'Internal server error' }); // never leak stack traces
};
