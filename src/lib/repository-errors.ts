import { AppError } from './errors.js';

export type RepositoryErrorCode =
  | 'REPOSITORY_NOT_FOUND'
  | 'REPOSITORY_CONFLICT'
  | 'REPOSITORY_VALIDATION_ERROR'
  | 'REPOSITORY_UNAUTHORIZED'
  | 'REPOSITORY_INTERNAL_ERROR';

export type RepositoryErrorDetails = Record<string, unknown> | undefined;

export class RepositoryError extends Error {
  readonly code: RepositoryErrorCode;

  readonly details?: RepositoryErrorDetails;

  readonly cause?: unknown;

  constructor(
    code: RepositoryErrorCode,
    message: string,
    details?: RepositoryErrorDetails,
    cause?: unknown,
  ) {
    super(message);
    this.name = 'RepositoryError';
    this.code = code;
    this.details = details;
    this.cause = cause;
  }
}

export class NotFoundRepositoryError extends RepositoryError {
  constructor(
    message = 'Resource not found',
    details?: RepositoryErrorDetails,
    cause?: unknown,
  ) {
    super('REPOSITORY_NOT_FOUND', message, details, cause);
    this.name = 'NotFoundRepositoryError';
  }
}

export class ConflictRepositoryError extends RepositoryError {
  constructor(
    message = 'Resource conflict',
    details?: RepositoryErrorDetails,
    cause?: unknown,
  ) {
    super('REPOSITORY_CONFLICT', message, details, cause);
    this.name = 'ConflictRepositoryError';
  }
}

export class ValidationRepositoryError extends RepositoryError {
  constructor(
    message = 'Validation failed',
    details?: RepositoryErrorDetails,
    cause?: unknown,
  ) {
    super('REPOSITORY_VALIDATION_ERROR', message, details, cause);
    this.name = 'ValidationRepositoryError';
  }
}

export class UnauthorizedRepositoryError extends RepositoryError {
  constructor(
    message = 'Unauthorized operation',
    details?: RepositoryErrorDetails,
    cause?: unknown,
  ) {
    super('REPOSITORY_UNAUTHORIZED', message, details, cause);
    this.name = 'UnauthorizedRepositoryError';
  }
}

export class InternalRepositoryError extends RepositoryError {
  constructor(
    message = 'Internal repository error',
    details?: RepositoryErrorDetails,
    cause?: unknown,
  ) {
    super('REPOSITORY_INTERNAL_ERROR', message, details, cause);
    this.name = 'InternalRepositoryError';
  }
}

const getSqlState = (error: unknown): string | undefined => {
  if (!error || typeof error !== 'object') {
    return undefined;
  }

  const details = error as { code?: string; cause?: { code?: string } };
  return details.code ?? details.cause?.code;
};

export const isRepositoryError = (error: unknown): error is RepositoryError =>
  error instanceof Error &&
  error.name.endsWith('RepositoryError') &&
  'code' in error;

export const mapRepositoryError = (
  error: unknown,
  fallbackMessage = 'Repository operation failed',
): RepositoryError => {
  if (isRepositoryError(error)) {
    return error;
  }

  const sqlState = getSqlState(error);
  if (sqlState === '23505') {
    return new ConflictRepositoryError(
      'Resource already exists',
      { sqlState },
      error,
    );
  }

  if (sqlState === '23502' || sqlState === '23503' || sqlState === '23514') {
    return new ValidationRepositoryError(
      'Invalid repository input',
      { sqlState },
      error,
    );
  }

  if (sqlState === '42501') {
    return new UnauthorizedRepositoryError(
      'Operation not allowed',
      { sqlState },
      error,
    );
  }

  if (sqlState === '40001' || sqlState === '40P01') {
    return new ConflictRepositoryError(
      'Concurrent write conflict',
      { sqlState },
      error,
    );
  }

  return new InternalRepositoryError(fallbackMessage, undefined, error);
};

export const repositoryErrorToAppError = (error: unknown): AppError | null => {
  if (!isRepositoryError(error)) {
    return null;
  }

  switch (error.code) {
    case 'REPOSITORY_NOT_FOUND':
      return new AppError(404, 'NOT_FOUND', 'Resource not found');
    case 'REPOSITORY_CONFLICT':
      return new AppError(409, 'CONFLICT', 'Conflict detected');
    case 'REPOSITORY_VALIDATION_ERROR':
      return new AppError(400, 'VALIDATION_ERROR', 'Invalid request payload');
    case 'REPOSITORY_UNAUTHORIZED':
      return new AppError(403, 'FORBIDDEN', 'Forbidden');
    case 'REPOSITORY_INTERNAL_ERROR':
    default:
      return new AppError(
        500,
        'INTERNAL_SERVER_ERROR',
        'Internal server error',
      );
  }
};

export const assertNonEmptyString = (value: string, field: string): string => {
  const normalized = value.trim();
  if (normalized.length === 0) {
    throw new ValidationRepositoryError(`${field} must not be empty`, {
      field,
    });
  }

  return normalized;
};

export const assertPositiveInteger = (value: number, field: string): number => {
  if (!Number.isInteger(value) || value <= 0) {
    throw new ValidationRepositoryError(`${field} must be a positive integer`, {
      field,
      value,
    });
  }

  return value;
};

export const assertNonNegativeInteger = (
  value: number,
  field: string,
): number => {
  if (!Number.isInteger(value) || value < 0) {
    throw new ValidationRepositoryError(
      `${field} must be a non-negative integer`,
      { field, value },
    );
  }

  return value;
};
