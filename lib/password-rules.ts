import { z } from "zod";
import { isPublishedPassword } from "./blocked-logins";

/** A new password: at least 8 characters, not one of the passwords published in the repo. */
export const newPassword = z.string().min(8, "Şifrə ən az 8 simvol olmalıdır").max(100)
  .refine((p) => !isPublishedPassword(p), "Bu şifrə açıq yayımlanıb, başqasını seçin");

/** The password rule a failed parse broke, as a message for the form (or undefined). */
export const passwordIssue = (e: z.ZodError) =>
  e.issues.find((i) => i.path[0] === "password" || i.path[0] === "newPassword")?.message;
