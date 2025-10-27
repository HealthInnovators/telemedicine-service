export interface Store<T> {
  get(id: string): Promise<T | undefined>;
  set(id: string, value: T): Promise<void>;
}

export class MemoryStore<T> implements Store<T> {
  private m = new Map<string, T>();
  async get(id: string) { return this.m.get(id); }
  async set(id: string, value: T) { this.m.set(id, value); }
}

export const createPgPool = (url: string) => {
  if (!url || url.startsWith('mock:')) return undefined;
  const mod = require('pg');
  const pool = new mod.Pool({ connectionString: url });
  return pool as any;
};

export class PgJSONStore<T> implements Store<T> {
  private ready = false;
  constructor(private pool: any, private table: string) {}
  private async ensure() {
    if (this.ready) return;
    await this.pool.query(
      `CREATE TABLE IF NOT EXISTS ${this.table} (
        id TEXT PRIMARY KEY,
        data JSONB NOT NULL,
        updated_at TIMESTAMPTZ DEFAULT now()
      )`
    );
    this.ready = true;
  }
  async get(id: string): Promise<T | undefined> {
    await this.ensure();
    const r = await this.pool.query(`SELECT data FROM ${this.table} WHERE id=$1`, [id]);
    return r.rows[0]?.data as T | undefined;
  }
  async set(id: string, value: T): Promise<void> {
    await this.ensure();
    await this.pool.query(
      `INSERT INTO ${this.table} (id, data) VALUES ($1, $2)
       ON CONFLICT (id) DO UPDATE SET data=EXCLUDED.data, updated_at=now()`,
      [id, value]
    );
  }
}
