import { neon } from "@neondatabase/serverless";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-http";
import * as schema from "./schema";

// Use placeholder during build if DATABASE_URL is not set.
// Actual queries will fail at request time without the real URL.
const url = process.env.DATABASE_URL || "postgresql://build-placeholder:x@localhost/placeholder";

function makeDb() {
  // Local development/tests only: DB_DRIVER=pg talks to a normal Postgres server.
  // Production never sets DB_DRIVER, so it keeps using the Neon HTTP driver.
  if (process.env.DB_DRIVER === "pg") {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { drizzle } = require("drizzle-orm/node-postgres") as typeof import("drizzle-orm/node-postgres");
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Pool } = require("pg") as typeof import("pg");
    return drizzle(new Pool({ connectionString: url }), { schema }) as unknown as ReturnType<typeof drizzleNeon<typeof schema>>;
  }
  return drizzleNeon(neon(url), { schema });
}

export const db = makeDb();
