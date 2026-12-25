import {
  pgTable, text, boolean, timestamp,
  doublePrecision, integer, primaryKey,
} from "drizzle-orm/pg-core";

// ─── GROUPS ─────────────────────────────────────────────────────────────
export const groups = pgTable("groups", {
  id:        text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  name:      text("name").notNull().unique(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ─── USERS ──────────────────────────────────────────────────────────────
export const users = pgTable("users", {
  id:              text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  name:            text("name"),
  email:           text("email").unique().notNull(),
  emailVerified:   timestamp("email_verified", { mode: "date" }),
  // e-mail confirmation link of a self sign-up (SHA-256 of the token; NULL = confirmed or not needed)
  emailConfirmHash:    text("email_confirm_hash"),
  emailConfirmExpires: timestamp("email_confirm_expires", { mode: "date" }),
  // "forgot password" link
  resetHash:       text("reset_hash"),
  resetExpires:    timestamp("reset_expires", { mode: "date" }),
  image:           text("image"),
  password:        text("password"),
  role:            text("role").notNull().default("student"),
  // student | admin | manager | reporter | worker | teacher
  isStudent:       boolean("is_student").notNull().default(true),
  groupName:       text("group_name"),    // legacy — kept for existing rows
  groupId:         text("group_id").references(() => groups.id, { onDelete: "set null" }),
  teacherId:       text("teacher_id"),    // FK added post-creation via ALTER; references users.id
  isBlocked:       boolean("is_blocked").notNull().default(false),
  lastSeenAt:      timestamp("last_seen_at"),
  createdAt:       timestamp("created_at").notNull().defaultNow(),
  // soft delete
  mustChangePassword: boolean("must_change_password").notNull().default(false), // one-time password set by an admin
  deletedAt:       timestamp("deleted_at"),
  deletionReason:  text("deletion_reason"),
});

// ─── NEXTAUTH ────────────────────────────────────────────────────────────
export const accounts = pgTable("accounts", {
  userId:            text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  type:              text("type").notNull(),
  provider:          text("provider").notNull(),
  providerAccountId: text("provider_account_id").notNull(),
  refresh_token:     text("refresh_token"),
  access_token:      text("access_token"),
  expires_at:        integer("expires_at"),
  token_type:        text("token_type"),
  scope:             text("scope"),
  id_token:          text("id_token"),
  session_state:     text("session_state"),
}, (t) => ({ pk: primaryKey({ columns: [t.provider, t.providerAccountId] }) }));

export const sessions = pgTable("sessions", {
  sessionToken: text("session_token").primaryKey(),
  userId:       text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expires:      timestamp("expires", { mode: "date" }).notNull(),
});

export const verificationTokens = pgTable("verification_tokens", {
  identifier: text("identifier").notNull(),
  token:      text("token").notNull(),
  expires:    timestamp("expires", { mode: "date" }).notNull(),
}, (t) => ({ pk: primaryKey({ columns: [t.identifier, t.token] }) }));

// ─── IMPERSONATION TOKENS ────────────────────────────────────────────────
export const impersonationTokens = pgTable("impersonation_tokens", {
  token:        text("token").primaryKey(),
  adminId:      text("admin_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  targetUserId: text("target_user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt:    timestamp("expires_at").notNull(),
  createdAt:    timestamp("created_at").notNull().defaultNow(),
});

// ─── QUESTIONS ───────────────────────────────────────────────────────────
export const questions = pgTable("questions", {
  id:             integer("id").primaryKey(),
  lectureId:      integer("lecture_id").notNull(),
  text:           text("text").notNull(),
  type:           text("type").notNull(),           // "single" | "multiple"
  options:        text("options").notNull(),         // JSON: string[]
  correctAnswers: text("correct_answers").notNull(), // JSON: number[]
  difficulty:     text("difficulty").notNull(),      // "easy"|"medium"|"hard"
  points:         integer("points").notNull(),
  imageUrl:       text("image_url"),
  explanation:    text("explanation"),
  teacherId:      text("teacher_id"),               // owner; null = global
  category:       text("category").notNull().default("ISTQB"), // e.g. "ISTQB", "Automation"
  similarGroup:   text("similar_group"),            // questions sharing a group are alternatives: a student gets at most one
  deletedAt:      timestamp("deleted_at"),
  createdAt:      timestamp("created_at").notNull().defaultNow(),
});

// ─── EXAMS ───────────────────────────────────────────────────────────────
export const exams = pgTable("exams", {
  id:               text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  title:            text("title").notNull(),
  groupId:          text("group_id").references(() => groups.id, { onDelete: "set null" }),
  teacherId:        text("teacher_id"),   // owner; null = global (admin-created)
  timeLimitMinutes: integer("time_limit_minutes"),
  isActive:         boolean("is_active").notNull().default(false),
  shuffleQuestions: boolean("shuffle_questions").notNull().default(true),
  shuffleOptions:   boolean("shuffle_options").notNull().default(true),
  balanceDifficulty: boolean("balance_difficulty").notNull().default(false), // same number of easy/medium/hard per student
  // when a student sees the right answers: "submit" right away | "end" once the exam is over for everyone | "never"
  revealAnswers:    text("reveal_answers").notNull().default("end"),
  targetType:       text("target_type").notNull().default("all"),
  // "all" | "student" | "non-student"
  questionCount:    integer("question_count"),
  startsAt:         timestamp("starts_at", { withTimezone: true }),  // optional window: students can start only between
  endsAt:           timestamp("ends_at", { withTimezone: true }),    // startsAt and endsAt (null = no limit)
  targetUsers:      text("target_users"),  // JSON user ids: only these students (null = whole group)
  passPct:          integer("pass_pct"),    // pass mark of this exam, 1-100 (null = the default, 70)
  // classic only: questions drawn per student (one per similar group); null = every attached question
  kind:             text("kind").notNull().default("classic"),
  // "classic" = old group-based test flow | "graded" = per-student access, open questions, manual grading
  deletedAt:        timestamp("deleted_at"),
  createdAt:        timestamp("created_at").notNull().defaultNow(),
});

// ─── QUESTION ↔ GROUPS (M2M) ─────────────────────────────────────────────
export const questionGroups = pgTable("question_groups", {
  questionId: integer("question_id").notNull().references(() => questions.id, { onDelete: "cascade" }),
  groupId:    text("group_id").notNull().references(() => groups.id, { onDelete: "cascade" }),
}, (t) => ({ pk: primaryKey({ columns: [t.questionId, t.groupId] }) }));

// ─── EXAM ↔ QUESTIONS (M2M) ──────────────────────────────────────────────
export const examQuestions = pgTable("exam_questions", {
  examId:     text("exam_id").notNull().references(() => exams.id, { onDelete: "cascade" }),
  questionId: integer("question_id").notNull().references(() => questions.id, { onDelete: "cascade" }),
}, (t) => ({ pk: primaryKey({ columns: [t.examId, t.questionId] }) }));

// ─── EXAM SESSIONS ───────────────────────────────────────────────────────
export const examSessions = pgTable("exam_sessions", {
  id:             text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  userId:         text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  examId:         text("exam_id").references(() => exams.id, { onDelete: "cascade" }),
  questionOrder:  text("question_order").notNull(),
  optionOrders:   text("option_orders").notNull(),
  answers:        text("answers").notNull().default("{}"),
  tabSwitches:    integer("tab_switches").notNull().default(0),
  proctor:        text("proctor"), // JSON lib/proctor.ts
  elapsedSeconds: integer("elapsed_seconds").notNull().default(0),
  startedAt:      timestamp("started_at").notNull().defaultNow(),
  lastActiveAt:   timestamp("last_active_at").notNull().defaultNow(),
  status:         text("status").notNull().default("in_progress"),
  // the moment the exam closes by itself (start + time limit, never past the exam's end); null = no limit
  deadlineAt:     timestamp("deadline_at", { withTimezone: true }),
  // set while the student is away from the exam page (closed the tab, left with «Sonra davam et»)
  leftAt:         timestamp("left_at", { withTimezone: true }),
  // a handed-in attempt opened again by staff: handing in updates that attempt
  reopenAttemptId: text("reopen_attempt_id"),
  deviceId:       text("device_id"),   // the device (cookie id) the run is bound to
  startIp:        text("start_ip"),    // IP when the run was bound to the device
});

// ─── EXAM ATTEMPTS ───────────────────────────────────────────────────────
export const examAttempts = pgTable("exam_attempts", {
  id:             text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  userId:         text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  examId:         text("exam_id").references(() => exams.id, { onDelete: "set null" }),
  answers:        text("answers").notNull(),
  score:          doublePrecision("score").notNull(),
  maxScore:       doublePrecision("max_score").notNull(),
  totalQuestions: integer("total_questions").notNull(),
  correctAnswers: integer("correct_answers").notNull(),
  tabSwitches:    integer("tab_switches").notNull().default(0),
  proctor:        text("proctor"), // JSON lib/proctor.ts
  questionOrder:  text("question_order"),
  optionOrders:   text("option_orders"),
  duration:       integer("duration"),
  startedAt:      timestamp("started_at").notNull().defaultNow(),
  completedAt:    timestamp("completed_at").notNull().defaultNow(),
});

// ─── MATERIALS ───────────────────────────────────────────────────────────
export const materials = pgTable("materials", {
  id:         text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  title:      text("title").notNull(),
  contentUrl: text("content_url").notNull(),
  groupId:    text("group_id").references(() => groups.id, { onDelete: "cascade" }),
  // null = all groups (old single-group field; new materials use targetGroups)
  targetGroups: text("target_groups"), // JSON group ids (null with groupId null = all groups)
  startDate:  timestamp("start_date").notNull().defaultNow(),
  endDate:    timestamp("end_date"),  // null = no expiry
  createdBy:  text("created_by").references(() => users.id, { onDelete: "set null" }),
  deletedAt:  timestamp("deleted_at"),
  createdAt:  timestamp("created_at").notNull().defaultNow(),
});

// ─── MESSAGES ────────────────────────────────────────────────────────────
export const messages = pgTable("messages", {
  id:         text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  senderId:   text("sender_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  receiverId: text("receiver_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  content:    text("content").notNull(),
  isRead:     boolean("is_read").notNull().default(false),
  createdAt:  timestamp("created_at").notNull().defaultNow(),
});

// ─── NOTIFICATIONS ───────────────────────────────────────────────────────
export const notifications = pgTable("notifications", {
  id:        text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  userId:    text("user_id").references(() => users.id, { onDelete: "cascade" }),
  // null = broadcast to all
  groupId:   text("group_id").references(() => groups.id, { onDelete: "cascade" }),
  // null = all groups
  title:     text("title").notNull(),
  message:   text("message").notNull(),
  type:      text("type").notNull().default("all"),
  // "individual" | "group" | "all"
  isRead:    boolean("is_read").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ─── ADVERTISEMENTS ──────────────────────────────────────────────────────
export const advertisements = pgTable("advertisements", {
  id:         text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  title:      text("title").notNull(),
  content:    text("content").notNull(),
  targetRole: text("target_role").notNull().default("all"),
  // "all" | "student" | specific role
  targetGroups: text("target_groups"), // JSON group ids (null = every group)
  isActive:   boolean("is_active").notNull().default(true),
  createdAt:  timestamp("created_at").notNull().defaultNow(),
});

// ─── NOTIFICATION READS ──────────────────────────────────────────────────
export const notificationReads = pgTable("notification_reads", {
  notificationId: text("notification_id").notNull().references(() => notifications.id, { onDelete: "cascade" }),
  userId:         text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
}, (t) => ({ pk: primaryKey({ columns: [t.notificationId, t.userId] }) }));

// ─── FEEDBACKS ───────────────────────────────────────────────────────────
export const feedbacks = pgTable("feedbacks", {
  id:          text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  fromUserId:  text("from_user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  toUserId:    text("to_user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  rating:      integer("rating").notNull(),   // 1-5
  comment:     text("comment"),
  type:        text("type").notNull(),        // "student_to_teacher" | "teacher_to_student"
  createdAt:   timestamp("created_at").notNull().defaultNow(),
});

// ─── TEACHER FORMS ───────────────────────────────────────────────────────
export const teacherForms = pgTable("teacher_forms", {
  id:          text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  teacherId:   text("teacher_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  title:       text("title").notNull(),
  description: text("description"),
  isActive:    boolean("is_active").notNull().default(true),
  questions:   text("questions").notNull().default("[]"), // JSON: FormQuestion[]
  targetGroups: text("target_groups"), // JSON group ids (null = all of the author's students)
  showResults: boolean("show_results").notNull().default(false), // students see the summed-up answers
  createdAt:   timestamp("created_at").notNull().defaultNow(),
});

// ─── TEACHER FORM ANSWERS ────────────────────────────────────────────────
export const teacherFormAnswers = pgTable("teacher_form_answers", {
  id:          text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  formId:      text("form_id").notNull().references(() => teacherForms.id, { onDelete: "cascade" }),
  studentId:   text("student_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  answers:     text("answers").notNull().default("{}"), // JSON: { [questionIndex]: string }
  submittedAt: timestamp("submitted_at").notNull().defaultNow(),
});

// ─── ACTIVITY LOGS ───────────────────────────────────────────────────────
export const activityLogs = pgTable("activity_logs", {
  id:         text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  actorId:    text("actor_id").references(() => users.id, { onDelete: "set null" }),
  actorEmail: text("actor_email"),
  action:     text("action").notNull(),
  // e.g. "user.create" | "user.delete" | "user.block" | "exam.start"
  // "exam.submit" | "material.upload" | "material.delete"
  // "notification.send" | "impersonation.start"
  targetType: text("target_type"),   // "user" | "exam" | "material" | etc.
  targetId:   text("target_id"),
  details:    text("details"),       // JSON extra info
  createdAt:  timestamp("created_at").notNull().defaultNow(),
});

// ─── GRADED EXAMS (kind = "graded") ──────────────────────────────────────
// Questions of one graded exam. Answer key, rubric and model answer never leave the server for students.
export const examItems = pgTable("exam_items", {
  id:          text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  examId:      text("exam_id").notNull().references(() => exams.id, { onDelete: "cascade" }),
  key:         text("key").notNull(),            // e.g. "A1" (teacher-facing label)
  position:    integer("position").notNull(),
  section:     text("section").notNull(),        // section id, e.g. "A"
  type:        text("type").notNull(),           // "single" | "multiple" | "text" | "code"
  text:        text("text").notNull(),           // limited HTML: b, i, code, ul, li, br
  code:        text("code"),                     // code snippet shown with the question
  topic:       text("topic"),
  options:     text("options").notNull().default("[]"),  // JSON [{id, text}]
  correct:     text("correct").notNull().default("[]"),  // JSON string[] (option ids)
  points:      doublePrecision("points").notNull(),
  rubric:      text("rubric"),                   // JSON {guide, criteria:[{label, weight, keywords:string[][]}]}
  modelAnswer: text("model_answer"),
  createdAt:   timestamp("created_at").notNull().defaultNow(),
});

// Section titles/hints of a graded exam (JSON array), stored separately from items.
export const examSections = pgTable("exam_sections", {
  examId:   text("exam_id").primaryKey().references(() => exams.id, { onDelete: "cascade" }),
  sections: text("sections").notNull().default("[]"), // JSON [{id, title, hint}]
});

// Who may open a graded exam: "view" = read-only, "take" = can sit the exam.
export const examAccess = pgTable("exam_access", {
  examId:     text("exam_id").notNull().references(() => exams.id, { onDelete: "cascade" }),
  userId:     text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  permission: text("permission").notNull(),     // "view" | "take"
  grantedBy:  text("granted_by"),
  createdAt:  timestamp("created_at").notNull().defaultNow(),
}, (t) => ({ pk: primaryKey({ columns: [t.examId, t.userId] }) }));

// One attempt of one student at one graded exam. Times are set by the server only.
export const examRuns = pgTable("exam_runs", {
  id:           text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  examId:       text("exam_id").notNull().references(() => exams.id, { onDelete: "cascade" }),
  userId:       text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  status:       text("status").notNull().default("in_progress"), // "in_progress" | "submitted" | "timeout"
  startedAt:    timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  deadlineAt:   timestamp("deadline_at", { withTimezone: true }).notNull(),
  submittedAt:  timestamp("submitted_at", { withTimezone: true }),
  lastSavedAt:  timestamp("last_saved_at", { withTimezone: true }),
  itemOrder:    text("item_order").notNull(),            // JSON string[] (item ids)
  optionOrders: text("option_orders").notNull(),         // JSON {itemId: optionId[]}
  answers:      text("answers").notNull().default("{}"), // JSON {itemId: string | string[]}
  events:       text("events").notNull().default("{}"),  // JSON anti-cheat counters
  autoScores:   text("auto_scores").notNull().default("{}"),   // JSON {itemId: number}
  manualScores: text("manual_scores").notNull().default("{}"), // JSON {itemId: number}
  comment:      text("comment"),
  totalScore:   doublePrecision("total_score"),
  maxScore:     doublePrecision("max_score"),
  publishedAt:  timestamp("published_at", { withTimezone: true }),
  emailedAt:    timestamp("emailed_at", { withTimezone: true }),
});

// ─── TYPES ───────────────────────────────────────────────────────────────
export type QuestionGroup  = typeof questionGroups.$inferSelect;
export type User           = typeof users.$inferSelect;
export type NewUser        = typeof users.$inferInsert;
export type Question       = typeof questions.$inferSelect;
export type NewQuestion    = typeof questions.$inferInsert;
export type Exam           = typeof exams.$inferSelect;
export type ExamSession    = typeof examSessions.$inferSelect;
export type ExamAttempt    = typeof examAttempts.$inferSelect;
export type Group          = typeof groups.$inferSelect;
export type Material       = typeof materials.$inferSelect;
export type Message        = typeof messages.$inferSelect;
export type Notification   = typeof notifications.$inferSelect;
export type Advertisement  = typeof advertisements.$inferSelect;
export type ActivityLog    = typeof activityLogs.$inferSelect;
export type NotificationRead = typeof notificationReads.$inferSelect;
export type Feedback       = typeof feedbacks.$inferSelect;
export type TeacherForm    = typeof teacherForms.$inferSelect;
export type TeacherFormAnswer = typeof teacherFormAnswers.$inferSelect;
export type ExamItem       = typeof examItems.$inferSelect;
export type ExamRun        = typeof examRuns.$inferSelect;
export type ExamAccess     = typeof examAccess.$inferSelect;
