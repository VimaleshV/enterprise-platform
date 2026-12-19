export class AppError extends Error {
  constructor(public status: number, message: string, public details?: unknown) {
    super(message);
  }
}

export const NotFound = (what = 'Resource') => new AppError(404, `${what} not found`);
export const Forbidden = () => new AppError(403, 'You do not have permission for this action');
export const Unauthorized = (msg = 'Authentication required') => new AppError(401, msg);
export const BadRequest = (msg: string, details?: unknown) => new AppError(400, msg, details);
