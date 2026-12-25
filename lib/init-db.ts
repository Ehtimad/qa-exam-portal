import { isBlockedLogin, isPublishedPassword } from "./blocked-logins";
import { rawSql } from "./raw-sql";
import bcrypt from "bcryptjs";

let initialized = false;

// Bump this whenever the migrations below change. A database already at this
// version skips the whole migration list (2 quick queries instead of ~160).
const INIT_VERSION = "v26-1";

let running: Promise<void> | null = null;

// One run at a time per server instance: concurrent callers share the same run
// instead of firing parallel ALTER TABLEs that lock the users table.
export function initDatabase(): Promise<void> {
  if (initialized) return Promise.resolve();
  running ??= runInit().finally(() => { running = null; });
  return running;
}

async function runInit() {
  if (initialized) return;

  const url = process.env.DATABASE_URL;
  if (!url) return;

  // Only set after successful completion (not at the start)
  // so that failures allow a retry on the next cold start

  const sql = rawSql(url);

  await sql`CREATE TABLE IF NOT EXISTS app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)`;
  const [ver] = await sql`SELECT value FROM app_meta WHERE key = 'init_version'`;
  if (ver?.value === INIT_VERSION) {
    await syncData(sql);
    initialized = true;
    return;
  }

  // The newest columns first: the code reads them on every page, and a long run
  // that is cut off (a cold start has little time) must not leave them out.
  await addRecentColumns(sql, true);

  // ── Core NextAuth tables ─────────────────────────────────────────────
  await sql`
    CREATE TABLE IF NOT EXISTS groups (
      id TEXT PRIMARY KEY,
      name TEXT UNIQUE NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`;

  await sql`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT,
      email TEXT UNIQUE NOT NULL,
      email_verified TIMESTAMPTZ,
      image TEXT,
      password TEXT,
      role TEXT NOT NULL DEFAULT 'student',
      group_name TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`;

  // ── Migrate existing users: add new columns safely ───────────────────
  await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS group_id TEXT REFERENCES groups(id) ON DELETE SET NULL`;
  await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS is_blocked BOOLEAN NOT NULL DEFAULT false`;
  await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ`;

  // Auto-verify only staff accounts (non-students) that predate verification requirement

  await sql`
    CREATE TABLE IF NOT EXISTS accounts (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      provider TEXT NOT NULL,
      provider_account_id TEXT NOT NULL,
      refresh_token TEXT,
      access_token TEXT,
      expires_at INTEGER,
      token_type TEXT,
      scope TEXT,
      id_token TEXT,
      session_state TEXT,
      PRIMARY KEY (provider, provider_account_id)
    )`;

  await sql`
    CREATE TABLE IF NOT EXISTS sessions (
      session_token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires TIMESTAMPTZ NOT NULL
    )`;

  await sql`
    CREATE TABLE IF NOT EXISTS verification_tokens (
      identifier TEXT NOT NULL,
      token TEXT NOT NULL,
      expires TIMESTAMPTZ NOT NULL,
      PRIMARY KEY (identifier, token)
    )`;

  await sql`
    CREATE TABLE IF NOT EXISTS impersonation_tokens (
      token TEXT PRIMARY KEY,
      admin_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      target_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TIMESTAMPTZ NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`;

  // ── Questions & Exams ────────────────────────────────────────────────
  await sql`
    CREATE TABLE IF NOT EXISTS questions (
      id INTEGER PRIMARY KEY,
      lecture_id INTEGER NOT NULL,
      text TEXT NOT NULL,
      type TEXT NOT NULL,
      options TEXT NOT NULL,
      correct_answers TEXT NOT NULL,
      difficulty TEXT NOT NULL,
      points INTEGER NOT NULL,
      image_url TEXT,
      explanation TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`;
  await sql`ALTER TABLE questions ADD COLUMN IF NOT EXISTS explanation TEXT`;

  await sql`
    CREATE TABLE IF NOT EXISTS exams (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      group_id TEXT REFERENCES groups(id) ON DELETE SET NULL,
      time_limit_minutes INTEGER,
      is_active BOOLEAN NOT NULL DEFAULT false,
      shuffle_questions BOOLEAN NOT NULL DEFAULT true,
      shuffle_options BOOLEAN NOT NULL DEFAULT true,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`;

  await sql`
    CREATE TABLE IF NOT EXISTS question_groups (
      question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
      group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
      PRIMARY KEY (question_id, group_id)
    )`;

  await sql`
    CREATE TABLE IF NOT EXISTS exam_questions (
      exam_id TEXT NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
      question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
      PRIMARY KEY (exam_id, question_id)
    )`;

  await sql`
    CREATE TABLE IF NOT EXISTS exam_sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      exam_id TEXT REFERENCES exams(id) ON DELETE CASCADE,
      question_order TEXT NOT NULL,
      option_orders TEXT NOT NULL,
      answers TEXT NOT NULL DEFAULT '{}',
      tab_switches INTEGER NOT NULL DEFAULT 0,
      elapsed_seconds INTEGER NOT NULL DEFAULT 0,
      started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_active_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      status TEXT NOT NULL DEFAULT 'in_progress'
    )`;
  await sql`ALTER TABLE exam_sessions ADD COLUMN IF NOT EXISTS elapsed_seconds INTEGER NOT NULL DEFAULT 0`;

  await sql`
    CREATE TABLE IF NOT EXISTS exam_attempts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      answers TEXT NOT NULL,
      score DOUBLE PRECISION NOT NULL,
      max_score DOUBLE PRECISION NOT NULL,
      total_questions INTEGER NOT NULL,
      correct_answers INTEGER NOT NULL,
      duration INTEGER,
      started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`;

  // Migrate exam_attempts: add new nullable columns
  await sql`ALTER TABLE exam_attempts ADD COLUMN IF NOT EXISTS exam_id TEXT REFERENCES exams(id) ON DELETE SET NULL`;
  await sql`ALTER TABLE exam_attempts ADD COLUMN IF NOT EXISTS tab_switches INTEGER NOT NULL DEFAULT 0`;
  await sql`ALTER TABLE exam_attempts ADD COLUMN IF NOT EXISTS question_order TEXT`;
  await sql`ALTER TABLE exam_attempts ADD COLUMN IF NOT EXISTS option_orders TEXT`;

  // ── LMS upgrade migrations ────────────────────────────────────────────
  await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS is_student BOOLEAN NOT NULL DEFAULT true`;
  await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ`;
  await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS deletion_reason TEXT`;
  await sql`ALTER TABLE exams ADD COLUMN IF NOT EXISTS target_type TEXT NOT NULL DEFAULT 'all'`;

  // ── Multi-tenancy: teacher → students relationship ────────────────────
  await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS teacher_id TEXT`;

  // ── Teacher isolation: ownership + soft delete on core tables ────────
  await sql`ALTER TABLE exams ADD COLUMN IF NOT EXISTS teacher_id TEXT`;
  await sql`ALTER TABLE exams ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ`;
  await sql`ALTER TABLE questions ADD COLUMN IF NOT EXISTS teacher_id TEXT`;
  await sql`ALTER TABLE questions ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ`;

  // Sync is_student flag: non-student roles → false

  await sql`
    CREATE TABLE IF NOT EXISTS materials (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      content_url TEXT NOT NULL,
      group_id TEXT REFERENCES groups(id) ON DELETE CASCADE,
      start_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      end_date TIMESTAMPTZ,
      created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`;
  // Must run after CREATE TABLE materials (a fresh database has no such table before it)
  await sql`ALTER TABLE materials ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ`;

  await sql`
    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      receiver_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      content TEXT NOT NULL,
      is_read BOOLEAN NOT NULL DEFAULT false,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`;

  await sql`
    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
      group_id TEXT REFERENCES groups(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'all',
      is_read BOOLEAN NOT NULL DEFAULT false,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`;

  await sql`
    CREATE TABLE IF NOT EXISTS advertisements (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      target_role TEXT NOT NULL DEFAULT 'all',
      is_active BOOLEAN NOT NULL DEFAULT true,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`;

  await sql`
    CREATE TABLE IF NOT EXISTS activity_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      actor_email TEXT,
      action TEXT NOT NULL,
      target_type TEXT,
      target_id TEXT,
      details TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`;

  await sql`
    CREATE TABLE IF NOT EXISTS notification_reads (
      notification_id TEXT NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      PRIMARY KEY (notification_id, user_id)
    )`;

  // ── Feedback system ───────────────────────────────────────────────────
  try {
    await sql`
      CREATE TABLE IF NOT EXISTS feedbacks (
        id TEXT PRIMARY KEY,
        from_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        to_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        rating INTEGER NOT NULL,
        comment TEXT,
        type TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`;
  } catch (e) { console.error("[init-db] feedbacks table:", e); }

  // ── Teacher forms (surveys) ───────────────────────────────────────────
  try {
    await sql`
      CREATE TABLE IF NOT EXISTS teacher_forms (
        id TEXT PRIMARY KEY,
        teacher_id TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT,
        is_active BOOLEAN NOT NULL DEFAULT true,
        questions TEXT NOT NULL DEFAULT '[]',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`;
  } catch (e) { console.error("[init-db] teacher_forms table:", e); }

  try {
    await sql`
      CREATE TABLE IF NOT EXISTS teacher_form_answers (
        id TEXT PRIMARY KEY,
        form_id TEXT NOT NULL,
        student_id TEXT NOT NULL,
        answers TEXT NOT NULL DEFAULT '{}',
        submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`;
  } catch (e) { console.error("[init-db] teacher_form_answers table:", e); }

  // ── Seed/sync all questions from lib/questions.ts (always upsert) ───
  {
    const { questions: qs } = await import("./questions");
    // Insert only seed questions that are missing. Existing rows are never
    // overwritten, so edits made in the admin panel are kept.
    const existing = await sql`SELECT id FROM questions WHERE id = ANY(${qs.map((q) => q.id)})`;
    const have = new Set(existing.map((r) => Number(r.id)));
    for (const q of qs.filter((x) => !have.has(x.id))) {
      await sql`
        INSERT INTO questions (id, lecture_id, text, type, options, correct_answers, difficulty, points)
        VALUES (
          ${q.id}, ${q.lecture}, ${q.text}, ${q.type},
          ${JSON.stringify(q.options)}, ${JSON.stringify(q.correctAnswers)},
          ${q.difficulty}, ${q.points}
        )
        ON CONFLICT (id) DO NOTHING`;
    }
    console.log(`[init-db] ${qs.length} sual DB-yə yükləndi/yeniləndi`);

    // Create a default exam with all questions only if no exams exist
    const [examCount] = await sql`SELECT count(*)::int AS c FROM exams`;
    if ((examCount.c as number) === 0) {
      const examId = crypto.randomUUID();
      await sql`
        INSERT INTO exams (id, title, is_active, shuffle_questions, shuffle_options)
        VALUES (${examId}, 'QA ISTQB İmtahan', true, true, true)`;
      for (const q of qs) {
        await sql`INSERT INTO exam_questions (exam_id, question_id) VALUES (${examId}, ${q.id})`;
      }
      console.log("[init-db] Default imtahan yaradıldı");
    }
  }

  // ── Graded exams (v16): per-student access, open questions, manual grading ──
  // Additive only: new tables + one new column with a default, old data untouched.
  await sql`ALTER TABLE exams ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'classic'`;
  await sql`
    CREATE TABLE IF NOT EXISTS exam_items (
      id TEXT PRIMARY KEY,
      exam_id TEXT NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
      key TEXT NOT NULL,
      position INTEGER NOT NULL,
      section TEXT NOT NULL,
      type TEXT NOT NULL,
      text TEXT NOT NULL,
      code TEXT,
      topic TEXT,
      options TEXT NOT NULL DEFAULT '[]',
      correct TEXT NOT NULL DEFAULT '[]',
      points DOUBLE PRECISION NOT NULL,
      rubric TEXT,
      model_answer TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`;
  await sql`
    CREATE TABLE IF NOT EXISTS exam_sections (
      exam_id TEXT PRIMARY KEY REFERENCES exams(id) ON DELETE CASCADE,
      sections TEXT NOT NULL DEFAULT '[]'
    )`;
  await sql`
    CREATE TABLE IF NOT EXISTS exam_access (
      exam_id TEXT NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      permission TEXT NOT NULL,
      granted_by TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (exam_id, user_id)
    )`;
  await sql`
    CREATE TABLE IF NOT EXISTS exam_runs (
      id TEXT PRIMARY KEY,
      exam_id TEXT NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'in_progress',
      started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      deadline_at TIMESTAMPTZ NOT NULL,
      submitted_at TIMESTAMPTZ,
      last_saved_at TIMESTAMPTZ,
      item_order TEXT NOT NULL,
      option_orders TEXT NOT NULL,
      answers TEXT NOT NULL DEFAULT '{}',
      events TEXT NOT NULL DEFAULT '{}',
      auto_scores TEXT NOT NULL DEFAULT '{}',
      manual_scores TEXT NOT NULL DEFAULT '{}',
      comment TEXT,
      total_score DOUBLE PRECISION,
      max_score DOUBLE PRECISION,
      published_at TIMESTAMPTZ,
      emailed_at TIMESTAMPTZ,
      UNIQUE (exam_id, user_id)
    )`;

  // Rate limiting table for brute-force protection
  await sql`
    CREATE TABLE IF NOT EXISTS login_rate_limits (
      email       TEXT        NOT NULL,
      attempts    INTEGER     NOT NULL DEFAULT 1,
      window_start TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (email)
    )`;

  // v17: question categories (ISTQB, Java QA Automation, ...). Old questions are ISTQB.
  await sql`ALTER TABLE questions ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'ISTQB'`;

  // v18: similar-question groups, per-student question count, one "Automation" category
  await sql`ALTER TABLE questions ADD COLUMN IF NOT EXISTS similar_group TEXT`;
  await sql`ALTER TABLE exams ADD COLUMN IF NOT EXISTS question_count INTEGER`;
  await sql`UPDATE questions SET category = 'Automation' WHERE category = 'Java QA Automation'`;

  // v19: several exams per group, each with an optional time window
  await sql`ALTER TABLE exams ADD COLUMN IF NOT EXISTS starts_at TIMESTAMPTZ`;
  await sql`ALTER TABLE exams ADD COLUMN IF NOT EXISTS ends_at TIMESTAMPTZ`;
  await sql`CREATE INDEX IF NOT EXISTS exam_attempts_user_exam_idx ON exam_attempts (user_id, exam_id)`;

  await addRecentColumns(sql); // again here for a brand-new database (tables exist now)

  await syncData(sql);

  await sql`
    INSERT INTO app_meta (key, value) VALUES ('init_version', ${INIT_VERSION})
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`;
  initialized = true;
  console.log("[init-db] Verilənlər bazası hazırdır");
}

type Sql = ReturnType<typeof rawSql>;

/** Columns added in v21 and later (idempotent). `early`: a table may not exist yet. */
async function addRecentColumns(sql: Sql, early = false) {
  const steps = [
    () => sql`ALTER TABLE exams ADD COLUMN IF NOT EXISTS target_users TEXT`,
    () => sql`ALTER TABLE teacher_forms ADD COLUMN IF NOT EXISTS target_groups TEXT`,
    () => sql`ALTER TABLE advertisements ADD COLUMN IF NOT EXISTS target_groups TEXT`,
    () => sql`ALTER TABLE materials ADD COLUMN IF NOT EXISTS target_groups TEXT`,
    () => sql`ALTER TABLE teacher_forms ADD COLUMN IF NOT EXISTS show_results BOOLEAN NOT NULL DEFAULT FALSE`,
    () => sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT FALSE`,
    () => sql`ALTER TABLE exams ADD COLUMN IF NOT EXISTS pass_pct INTEGER`,
    // v24: difficulty balance, proctoring signals, e-mail confirmation and password reset
    () => sql`ALTER TABLE exams ADD COLUMN IF NOT EXISTS balance_difficulty BOOLEAN NOT NULL DEFAULT FALSE`,
    () => sql`ALTER TABLE exam_sessions ADD COLUMN IF NOT EXISTS proctor TEXT`,
    () => sql`ALTER TABLE exam_attempts ADD COLUMN IF NOT EXISTS proctor TEXT`,
    () => sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS email_confirm_hash TEXT`,
    () => sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS email_confirm_expires TIMESTAMPTZ`,
    () => sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_hash TEXT`,
    () => sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_expires TIMESTAMPTZ`,
    // v25: a fixed deadline on the server, leaving the page, reopening a handed-in exam
    () => sql`ALTER TABLE exam_sessions ADD COLUMN IF NOT EXISTS deadline_at TIMESTAMPTZ`,
    () => sql`ALTER TABLE exam_sessions ADD COLUMN IF NOT EXISTS left_at TIMESTAMPTZ`,
    () => sql`ALTER TABLE exam_sessions ADD COLUMN IF NOT EXISTS reopen_attempt_id TEXT`,
    // v26: answers stay hidden until the exam is over (shared answers, a classmate still writing)
    () => sql`ALTER TABLE exams ADD COLUMN IF NOT EXISTS reveal_answers TEXT NOT NULL DEFAULT 'end'`,
    // v26: one device per exam session, and where it was started
    () => sql`ALTER TABLE exam_sessions ADD COLUMN IF NOT EXISTS device_id TEXT`,
    () => sql`ALTER TABLE exam_sessions ADD COLUMN IF NOT EXISTS start_ip TEXT`,
  ];
  for (const step of steps) {
    try { await step(); } catch (e) { if (!early) throw e; }
  }
}


// Data fixes that must keep running on every cold start (cheap, idempotent).
// Schema migrations above them are skipped once the database is at INIT_VERSION.
async function syncData(sql: Sql) {
  // lecture number from the "L3 · …" similar group (CSV imports used to store 1 for all)
  await sql`UPDATE questions SET lecture_id = substring(similar_group from '^L([0-9]{1,3})')::int
    WHERE similar_group ~ '^L[0-9]{1,3}( |$|·)' AND lecture_id <> substring(similar_group from '^L([0-9]{1,3})')::int`.catch(() => {});
  await sql`DELETE FROM login_rate_limits WHERE window_start < NOW() - INTERVAL '1 day'`.catch(() => {});
  // staff made by an admin; a self-registered teacher waits for approval
  await sql`UPDATE users SET email_verified = created_at WHERE email_verified IS NULL AND role NOT IN ('student','teacher')`;
  await sql`UPDATE users SET is_student = false WHERE role IN ('admin','manager','reporter','worker','teacher') AND is_student = true`;

  // ── Default teacher: assign existing students to Ehtimad İsmayılov ───
  try {
    const [teacher] = await sql`
      SELECT id FROM users
      WHERE role = 'teacher'
        AND (name ILIKE '%Ehtimad%' OR email ILIKE '%ehtimad%')
        AND deleted_at IS NULL
      LIMIT 1`;
    if (teacher) {
      await sql`
        UPDATE users
        SET teacher_id = ${teacher.id}
        WHERE role = 'student'
          AND teacher_id IS NULL
          AND deleted_at IS NULL`;
      console.log("[init-db] Mövcud tələbələr müəllimə bağlandı:", teacher.id);
    }
  } catch (e) { console.error("[init-db] default teacher migration:", e); }

  // ── Assign existing NULL teacher_id records to admin ─────────────────
  try {
    const [adminUser] = await sql`SELECT id FROM users WHERE role = 'admin' LIMIT 1`;
    if (adminUser) {
      await sql`UPDATE questions SET teacher_id = ${adminUser.id} WHERE teacher_id IS NULL`;
      await sql`UPDATE exams SET teacher_id = ${adminUser.id} WHERE teacher_id IS NULL`;
      await sql`UPDATE materials SET created_by = ${adminUser.id} WHERE created_by IS NULL`;
    }
  } catch (e) { console.error("[init-db] assign null teacher_id to admin:", e); }

  // ── Seed admin ───────────────────────────────────────────────────────
  // Only from ADMIN_EMAIL + ADMIN_PASSWORD (a strong one), only for an empty database.
  // There is no built-in default: a published default password must never open the site.
  const [adminRow] = await sql`SELECT count(*)::int AS c FROM users WHERE role='admin'`;
  const seedEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const seedPassword = process.env.ADMIN_PASSWORD ?? "";
  if ((adminRow.c as number) === 0 && seedEmail && seedPassword.length >= 10 && !isPublishedPassword(seedPassword) && !isBlockedLogin(seedEmail)) {
    const id = crypto.randomUUID();
    const hash = await bcrypt.hash(seedPassword, 12);
    await sql`
      INSERT INTO users (id, name, email, password, role, email_verified)
      VALUES (${id}, ${process.env.ADMIN_NAME ?? "Admin"}, ${seedEmail}, ${hash}, 'admin', NOW())`;
    console.log("[init-db] Admin yaradıldı");
  } else if ((adminRow.c as number) === 0) {
    console.warn("[init-db] Admin yoxdur: ADMIN_EMAIL və güclü ADMIN_PASSWORD (10+ simvol) təyin edin");
  }

  // Groups used to be filled from users.group_name here on every start. That
  // brought deleted groups back (their name stayed on the users), so it is gone:
  // the one-time move to the groups table happened long ago.
}
