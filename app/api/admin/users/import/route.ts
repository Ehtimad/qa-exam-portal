import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import bcrypt from "bcryptjs";
import { randomInt } from "node:crypto";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { users, groups } from "@/lib/schema";
import { eq, isNull, sql } from "drizzle-orm";
import { freeDeletedEmails } from "@/lib/free-email";
import { canManageUsers } from "@/lib/rbac";
import { logActivity } from "@/lib/activity";

// Students from an Excel / CSV sheet. Columns (first row = headings):
//   Ad Soyad | E-poçt | Qrup | Şifrə (boş = avtomatik) | Müəllim e-poçtu (admin üçün)
// mode=check only reports what would happen; mode=import creates the accounts.

const MAX_ROWS = 500;

async function requireImporter() {
  const session = await auth();
  if (!session) return null;
  if (canManageUsers(session.user.role) || session.user.role === "teacher") return session;
  return null;
}

const norm = (s: unknown) => String(s ?? "").trim();
const key = (s: string) => s.toLowerCase().replace(/[\s_\-.]/g, "").replace(/ə/g, "e").replace(/ç/g, "c").replace(/ş/g, "s").replace(/ü/g, "u").replace(/ö/g, "o").replace(/ğ/g, "g").replace(/ı/g, "i");
const COLS: Record<string, "name" | "email" | "group" | "password" | "teacher"> = {
  adsoyad: "name", ad: "name", name: "name", fullname: "name",
  epoct: "email", email: "email", mail: "email", epocht: "email",
  qrup: "group", group: "group",
  sifre: "password", password: "password", parol: "password",
  muellimepoctu: "teacher", muellim: "teacher", teacher: "teacher", teacheremail: "teacher",
};

function makePassword(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  let p = "";
  for (let i = 0; i < 10; i++) p += chars[randomInt(chars.length)];
  return p + "!" + randomInt(10);
}

export type ImportRow = {
  row: number; name: string; email: string; group: string | null;
  status: "ok" | "error"; error?: string; password?: string; generated?: boolean;
};

export async function POST(req: NextRequest) {
  const session = await requireImporter();
  if (!session) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const isTeacher = session.user.role === "teacher";

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  const mode = form?.get("mode") === "import" ? "import" : "check";
  const defaultGroupId = norm(form?.get("groupId")) || null;
  if (!(file instanceof File)) return NextResponse.json({ error: "Fayl seçin" }, { status: 400 });
  if (file.size > 2 * 1024 * 1024) return NextResponse.json({ error: "Fayl 2 MB-dan böyük olmamalıdır" }, { status: 400 });

  let sheetRows: Record<string, unknown>[];
  try {
    const wb = XLSX.read(Buffer.from(await file.arrayBuffer()), { type: "buffer" });
    sheetRows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: "" });
  } catch {
    return NextResponse.json({ error: "Faylı oxumaq olmadı: .xlsx, .xls və ya .csv olmalıdır" }, { status: 400 });
  }
  if (sheetRows.length === 0) return NextResponse.json({ error: "Faylda sətir yoxdur" }, { status: 400 });
  if (sheetRows.length > MAX_ROWS) return NextResponse.json({ error: `Bir dəfəyə ən çox ${MAX_ROWS} tələbə` }, { status: 400 });

  const allGroups = await db.select({ id: groups.id, name: groups.name }).from(groups);
  const groupByName = new Map(allGroups.map((g) => [g.name.trim().toLowerCase(), g]));
  const defaultGroup = defaultGroupId ? allGroups.find((g) => g.id === defaultGroupId) ?? null : null;
  const teachers = isTeacher ? [] : await db.select({ id: users.id, email: users.email }).from(users).where(eq(users.role, "teacher"));
  const teacherByEmail = new Map(teachers.map((t) => [t.email.toLowerCase(), t.id]));
  // only live accounts block an address: a deleted one gives it up on import
  const existing = new Set((await db.select({ email: sql<string>`lower(${users.email})` }).from(users).where(isNull(users.deletedAt))).map((u) => u.email));

  const seen = new Set<string>();
  const result: ImportRow[] = [];
  const toInsert: (typeof users.$inferInsert)[] = [];

  for (const [i, raw] of sheetRows.entries()) {
    const r: Partial<Record<"name" | "email" | "group" | "password" | "teacher", string>> = {};
    for (const [k, v] of Object.entries(raw)) { const c = COLS[key(k)]; if (c) r[c] = norm(v); }
    const name = r.name ?? "", email = (r.email ?? "").toLowerCase();
    const out: ImportRow = { row: i + 2, name, email, group: null, status: "ok" };
    const fail = (e: string) => { out.status = "error"; out.error = e; result.push(out); };

    if (!name && !email) continue; // an empty line
    if (name.length < 2) { fail("Ad Soyad ən azı 2 hərf"); continue; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { fail("E-poçt düzgün deyil"); continue; }
    if (existing.has(email)) { fail("Bu e-poçt artıq qeydiyyatdadır"); continue; }
    if (seen.has(email)) { fail("Faylda təkrarlanır"); continue; }
    const g = r.group ? groupByName.get(r.group.toLowerCase()) : defaultGroup;
    if (r.group && !g) { fail(`«${r.group}» qrupu tapılmadı`); continue; }
    if (!g) { fail("Qrup yoxdur: sütunda yazın və ya yuxarıda seçin"); continue; }
    out.group = g.name;
    let teacherId: string | null = isTeacher ? session.user.id : null;
    if (!isTeacher && r.teacher) {
      teacherId = teacherByEmail.get(r.teacher.toLowerCase()) ?? null;
      if (!teacherId) { fail(`Müəllim tapılmadı: ${r.teacher}`); continue; }
    }
    if (r.password && r.password.length < 8) { fail("Şifrə ən azı 8 simvol"); continue; }
    seen.add(email);
    const password = r.password || makePassword();
    out.generated = !r.password;
    if (mode === "import") out.password = password; // shown once, for handing out
    result.push(out);
    toInsert.push({
      name, email, password: password, role: "student", groupId: g.id, groupName: g.name, teacherId,
      isStudent: true, emailVerified: new Date(), mustChangePassword: true,
    });
  }

  const okCount = result.filter((r) => r.status === "ok").length;
  if (mode === "import" && toInsert.length > 0) {
    for (const u of toInsert) u.password = await bcrypt.hash(u.password!, 10);
    await freeDeletedEmails(toInsert.map((u) => u.email));
    for (let i = 0; i < toInsert.length; i += 100) await db.insert(users).values(toInsert.slice(i, i + 100));
    await logActivity({ actorId: session.user.id, actorEmail: session.user.email, action: "user.import", details: { created: toInsert.length, rows: result.length } }).catch(() => {});
  }
  return NextResponse.json({ mode, ok: okCount, errors: result.length - okCount, rows: result });
}
