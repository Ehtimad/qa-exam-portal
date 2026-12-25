import nodemailer from "nodemailer";
import { CONFIRM_HOURS } from "./tokens";

// SMTP settings come from environment variables (Vercel → Settings → Environment Variables).
// Gmail: SMTP_HOST=smtp.gmail.com, SMTP_PORT=465, SMTP_USER=<gmail>, SMTP_PASS=<16-char app password>.
// MAIL_TRANSPORT=json (local tests only) prints the message instead of sending it.
export function mailConfigured(): boolean {
  return process.env.MAIL_TRANSPORT === "json" || !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

function transport() {
  if (process.env.MAIL_TRANSPORT === "json") return nodemailer.createTransport({ jsonTransport: true });
  const port = Number(process.env.SMTP_PORT ?? 465);
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST, port, secure: port === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
}

export async function sendMail(to: string, subject: string, html: string, text: string) {
  const from = process.env.MAIL_FROM || process.env.SMTP_USER || "exam@localhost";
  const info = await transport().sendMail({ from, to, subject, html, text });
  if (process.env.MAIL_TRANSPORT === "json") console.log("[mail:json]", (info as { message?: string }).message);
  return info;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

export function resultEmail(p: {
  name: string; examTitle: string; score: number; max: number; pct: number; level: string;
  sections: { title: string; score: number; max: number }[]; comment: string | null; url: string;
}) {
  const rows = p.sections.map((s) => `<tr><td style="padding:6px 10px;border-bottom:1px solid #eee">${esc(s.title)}</td><td style="padding:6px 10px;border-bottom:1px solid #eee;text-align:right">${s.score} / ${s.max}</td></tr>`).join("");
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#15202e">
  <h2 style="margin:0 0 8px">${esc(p.examTitle)} — nəticəniz</h2>
  <p>Salam, ${esc(p.name)}!</p>
  <p style="font-size:28px;font-weight:bold;margin:16px 0 4px;color:#1f5fd6">${p.score} / ${p.max} bal</p>
  <p style="margin:0 0 16px">${p.pct}% · Səviyyə: <b>${esc(p.level)}</b></p>
  <table style="border-collapse:collapse;width:100%;font-size:14px">${rows}</table>
  ${p.comment ? `<p style="margin-top:16px;padding:12px;background:#f5f6f8;border-radius:8px;white-space:pre-wrap">${esc(p.comment)}</p>` : ""}
  <p style="margin-top:20px;font-size:13px;color:#5b6675">Portalda bax: <a href="${esc(p.url)}">${esc(p.url)}</a></p>
</div>`;
  const text = `${p.examTitle} — nəticəniz\n\n${p.score} / ${p.max} bal (${p.pct}%), səviyyə: ${p.level}\n\n` +
    p.sections.map((s) => `${s.title}: ${s.score} / ${s.max}`).join("\n") + (p.comment ? `\n\nMüəllim qeydi:\n${p.comment}` : "") + `\n\n${p.url}`;
  return { html, text, subject: `${p.examTitle}: nəticəniz ${p.score}/${p.max}` };
}

function actionEmail(title: string, intro: string, button: string, url: string, note: string) {
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#15202e">
  <h2 style="margin:0 0 12px">${esc(title)}</h2>
  <p>${esc(intro)}</p>
  <p style="margin:24px 0"><a href="${esc(url)}" style="background:#1f5fd6;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold">${esc(button)}</a></p>
  <p style="font-size:13px;color:#5b6675">Düymə işləmirsə, bu linki brauzerə yapışdırın:<br><a href="${esc(url)}">${esc(url)}</a></p>
  <p style="font-size:13px;color:#5b6675">${esc(note)}</p>
</div>`;
  const text = `${title}\n\n${intro}\n\n${url}\n\n${note}`;
  return { html, text, subject: title };
}

export function confirmEmail(name: string, url: string) {
  return actionEmail("E-poçtunuzu təsdiqləyin", `Salam, ${name}! QA imtahan portalında qeydiyyatı bitirmək üçün e-poçtunuzu təsdiqləyin.`,
    "E-poçtu təsdiqlə", url, `Link ${CONFIRM_HOURS} saat etibarlıdır. Vaxtı keçsə, giriş səhifəsindən yenisini istəyin. Qeydiyyatdan siz keçməmisinizsə, bu məktubu nəzərə almayın.`);
}

export function resetEmail(name: string, url: string) {
  return actionEmail("Şifrənin sıfırlanması", `Salam, ${name}! Şifrənizi sıfırlamaq istənildi. Yeni şifrə təyin etmək üçün düyməyə basın.`,
    "Yeni şifrə təyin et", url, "Link 1 saat etibarlıdır və bir dəfə işləyir. Siz istəməmisinizsə, heç nə etməyin: şifrəniz dəyişməyəcək.");
}
