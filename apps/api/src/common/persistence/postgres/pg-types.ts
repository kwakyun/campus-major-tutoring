export type PgQueryRow = Record<string, unknown>;

export interface PgQueryResult<T extends PgQueryRow = PgQueryRow> {
  rows: T[];
  rowCount: number | null;
}

export interface PgQueryable {
  query<T extends PgQueryRow = PgQueryRow>(
    text: string,
    values?: readonly unknown[],
  ): Promise<PgQueryResult<T>>;
}

export interface PgPoolClientLike extends PgQueryable {
  release(err?: Error | boolean): void;
}

export interface PgPoolLike extends PgQueryable {
  connect(): Promise<PgPoolClientLike>;
  end(): Promise<void>;
}

export interface PgPoolConfig {
  connectionString?: string;
  max?: number;
  idleTimeoutMillis?: number;
  connectionTimeoutMillis?: number;
}
