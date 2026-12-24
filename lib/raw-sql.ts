import { neon } from "@neondatabase/serverless";

// Tagged-template SQL client.
// Production (Vercel): Neon HTTP driver — unchanged behaviour.
// Local development/tests only: DB_DRIVER=pg uses a normal Postgres server via `pg`.
type SqlTag = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<Record<string, unknown>[]>;

let pgPool: import("pg").Pool | null = null;

export function rawSql(url: string): SqlTag {
  if (process.env.DB_DRIVER === "pg") {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Pool } = require("pg") as typeof import("pg");
    pgPool ??= new Pool({ connectionString: url });
    const pool = pgPool;
    return async (strings, ...values) => {
      let text = strings[0];
      for (let i = 1; i < strings.length; i++) text += `$${i}` + strings[i];
      const res = await pool.query(text, values as unknown[]);
      return res.rows;
    };
  }
  return neon(url) as unknown as SqlTag;
}
