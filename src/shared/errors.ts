export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown
  ) {
    super(message)
  }
}

export const badRequest = (message: string, details?: unknown) =>
  new AppError(400, 'bad_request', message, details)

export const unauthorized = (message = 'Authentication is required') =>
  new AppError(401, 'unauthorized', message)

export const forbidden = (message = 'Access denied') =>
  new AppError(403, 'forbidden', message)

export const notFound = (message = 'Resource not found') =>
  new AppError(404, 'not_found', message)

export const conflict = (message: string) =>
  new AppError(409, 'conflict', message)
