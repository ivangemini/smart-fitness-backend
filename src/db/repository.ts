import type { Database } from './client.js';

export type RepositoryDb = Pick<
  Database,
  'select' | 'insert' | 'update' | 'delete' | 'transaction' | 'execute'
>;

export type PaginationInput = {
  limit?: number;
  offset?: number;
};

export type PaginationResult<T> = {
  items: T[];
  total: number;
  limit: number;
  offset: number;
  page: number;
  pageSize: number;
};
