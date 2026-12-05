export type SqlValue = string | number | null;

export type QueryResult<T> = {
  results: T[];
  meta: { changes: number };
};

export interface Statement {
  bind(...values: SqlValue[]): Statement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<QueryResult<T>>;
  run<T = Record<string, unknown>>(): Promise<QueryResult<T>>;
}

export interface Database {
  prepare(sql: string): Statement;
  batch<T = unknown>(statements: Statement[]): Promise<QueryResult<T>[]>;
}

export interface BannerStorage {
  get(key: string): Promise<{ body: ReadableStream; contentType: string; etag: string } | null>;
  put(key: string, bytes: ArrayBuffer, contentType: string): Promise<void>;
  delete(key: string): Promise<void>;
}
