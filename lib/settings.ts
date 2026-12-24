import { db } from "./db";
import { sql } from "drizzle-orm";
import { applyPermissions } from "./rbac";
import { DEFAULT_PASS_PCT, defaultMatrix, type PermissionMatrix } from "./permissions";

// Admin settings kept in app_meta: the role permission matrix and the pass mark.
// Read at most every 10 s per server instance, so a change reaches every
// instance within seconds.
const TTL_MS = 10_000;
let loadedAt = 0;
let passPct = DEFAULT_PASS_PCT;
let perms: PermissionMatrix = defaultMatrix();
let loading: Promise<void> | null = null;

async function read() {
  try {
    const rows = await db.execute(sql`SELECT key, value FROM app_meta WHERE key IN ('role_permissions', 'pass_pct')`);
    const list = (Array.isArray(rows) ? rows : (rows as { rows: unknown[] }).rows) as { key: string; value: string }[];
    const map = Object.fromEntries(list.map((r) => [r.key, r.value]));
    perms = map.role_permissions ? { ...defaultMatrix(), ...JSON.parse(map.role_permissions) } : defaultMatrix();
    const p = Number(map.pass_pct);
    passPct = Number.isFinite(p) && p >= 1 && p <= 100 ? p : DEFAULT_PASS_PCT;
    applyPermissions(perms);
  } catch {
    // table not there yet (first start): keep the defaults
  }
  loadedAt = Date.now();
}

export async function loadSettings(force = false) {
  if (!force && Date.now() - loadedAt < TTL_MS) return;
  loading ??= read().finally(() => { loading = null; });
  await loading;
}

export async function getPassPct(): Promise<number> {
  await loadSettings();
  return passPct;
}

export async function getPermissionMatrix(): Promise<PermissionMatrix> {
  await loadSettings();
  return perms;
}

async function put(key: string, value: string) {
  await db.execute(sql`INSERT INTO app_meta (key, value) VALUES (${key}, ${value})
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`);
}

export async function savePermissionMatrix(m: PermissionMatrix) {
  await put("role_permissions", JSON.stringify(m));
  await loadSettings(true);
}

export async function savePassPct(p: number) {
  await put("pass_pct", String(p));
  await loadSettings(true);
}
