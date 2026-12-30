export type DomainErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'INSUFFICIENT_STOCK'
  | 'TOO_MANY_REQUESTS'
  | 'TENANT_SELECTION_REQUIRED'
  | 'SERVICE_UNAVAILABLE'
  | 'PAYLOAD_TOO_LARGE';

export class DomainError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: DomainErrorCode,
    message: string,
    public readonly details: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = 'DomainError';
  }

  static badRequest(message: string, details: Record<string, unknown> = {}): DomainError {
    return new DomainError(400, 'VALIDATION_ERROR', message, details);
  }

  static tenantSelectionRequired(
    message = 'Specify X-Tenant-Slug to select a tenant.',
  ): DomainError {
    return new DomainError(400, 'TENANT_SELECTION_REQUIRED', message);
  }

  static unauthorized(message = 'Authentication required.'): DomainError {
    return new DomainError(401, 'UNAUTHORIZED', message);
  }

  static forbidden(message = 'You do not have permission to perform this action.'): DomainError {
    return new DomainError(403, 'FORBIDDEN', message);
  }

  static notFound(message = 'Resource not found.'): DomainError {
    return new DomainError(404, 'NOT_FOUND', message);
  }

  static conflict(message: string): DomainError {
    return new DomainError(409, 'CONFLICT', message);
  }

  static insufficientStock(
    message = 'Insufficient available stock.',
    details: Record<string, unknown> = {},
  ): DomainError {
    return new DomainError(409, 'INSUFFICIENT_STOCK', message, details);
  }

  static tooManyRequests(message = 'Too many attempts. Please try again later.'): DomainError {
    return new DomainError(429, 'TOO_MANY_REQUESTS', message);
  }
}
