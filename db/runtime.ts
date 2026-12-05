import { createClient, type Client, type ResultSet } from "@libsql/client";
import { del, get, put } from "@vercel/blob";
import type { BannerStorage, Database, QueryResult, SqlValue, Statement } from "./runtime-types";

function queryResult<T>(result: ResultSet): QueryResult<T> {
  return { results: result.rows as T[], meta: { changes: result.rowsAffected } };
}

class LibsqlStatement implements Statement {
  constructor(private client: Client, readonly sql: string, readonly args: SqlValue[] = []) {}

  bind(...args: SqlValue[]) {
    return new LibsqlStatement(this.client, this.sql, args);
  }

  async all<T>() {
    return queryResult<T>(await this.client.execute({ sql: this.sql, args: this.args }));
  }

  run<T>() {
    return this.all<T>();
  }

  async first<T>() {
    return (await this.all<T>()).results[0] ?? null;
  }
}

let database: Database | undefined;

export function getDatabase(): Database | undefined {
  const url = process.env.TURSO_DATABASE_URL;
  if (!url) return undefined;
  if (database) return database;
  const client = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN });
  database = {
    prepare: (sql) => new LibsqlStatement(client, sql),
    async batch<T>(statements: Statement[]) {
      const queries = statements.map((statement) => {
        if (!(statement instanceof LibsqlStatement)) throw new Error("Unexpected database statement.");
        return { sql: statement.sql, args: statement.args };
      });
      const readOnly = queries.every(({ sql }) => /^\s*SELECT\b/i.test(sql));
      const results = await client.batch(queries, readOnly ? "read" : "write");
      return results.map(queryResult<T>);
    },
  };
  return database;
}

export function getBannerStorage(): BannerStorage | undefined {
  if (!process.env.BLOB_READ_WRITE_TOKEN && !process.env.BLOB_STORE_ID) return undefined;
  return {
    async get(key) {
      const result = await get(key, { access: "private" });
      return result?.statusCode === 200 ? { body: result.stream, contentType: result.blob.contentType, etag: result.blob.etag } : null;
    },
    async put(key, bytes, contentType) {
      await put(key, bytes, { access: "private", contentType });
    },
    delete: (key) => del(key),
  };
}
