/**
 * E-posta gönderimi: kendi posta sunucumuz üzerinden SMTP (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`,
 * `SMTP_PASS`, `MAIL_FROM`; değerler yalnız Vercel'de ve `.env.local`'de durur). Doğrudan Vercel'den
 * gönderilmez: alan adının SPF/DMARC kuralı (`-all`, `p=reject`) yalnız o sunucuyu kabul ediyor.
 *
 * SMTP ayarlı değilse geliştirmede kod konsola yazılır; üretimde e-postayla giriş kapalı görünür.
 */

import { COLORS } from "./theme.js";
import nodemailer, { type Transporter } from "nodemailer";
import type { Lang } from "./i18n.js";

export interface Mail {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export type Mailer = (m: Mail) => Promise<void>;

const isProduction = () => process.env.VERCEL_ENV === "production";
/** Gönderen adresi; `SMTP_FROM` adı da kabul edilir. */
const mailFrom = () => process.env.MAIL_FROM || process.env.SMTP_FROM;

export function mailConfigured(): boolean {
  return !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS && mailFrom());
}

/** E-postayla giriş kullanılabilir mi (SMTP var ya da geliştirmedeyiz). */
export const emailLoginAvailable = () => mailConfigured() || !isProduction();

let transport: Transporter | null = null;

export const sendMail: Mailer = async (m) => {
  if (!mailConfigured()) {
    if (isProduction()) throw new Error("mail is not configured");
    console.log(`[mail] ${m.to} · ${m.subject}\n${m.text}`);
    return;
  }
  const port = Number(process.env.SMTP_PORT ?? 465);
  transport ??= nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    requireTLS: port !== 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 10000,
  });
  await transport.sendMail({ from: mailFrom(), to: m.to, subject: m.subject, text: m.text, html: m.html });
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Giriş kodu e-postası. */
export function codeMail(lang: Lang, to: string, code: string): Mail {
  const tr = lang === "tr";
  const subject = tr ? `Cubby giriş kodun: ${code}` : `Your Cubby sign-in code: ${code}`;
  const lines = tr
    ? [`Cubby'ye giriş kodun: ${code}`, "Kod 10 dakika geçerli.", "Bu isteği sen yapmadıysan bu e-postayı görmezden gelebilirsin."]
    : [`Your Cubby sign-in code: ${code}`, "The code is valid for 10 minutes.", "If you didn't ask for it, you can ignore this email."];
  const html = `<!doctype html><html lang="${lang}"><body style="margin:0;padding:32px;background:${COLORS.bg};color:${COLORS.text};font-family:'Segoe UI',system-ui,sans-serif">
<p style="margin:0 0 6px;color:${COLORS.text2};font-size:15px">${esc(tr ? "Cubby'ye giriş kodun" : "Your Cubby sign-in code")}</p>
<p style="margin:0 0 18px;font-size:36px;font-weight:700;letter-spacing:.18em;font-family:Consolas,monospace">${esc(code)}</p>
<p style="margin:0 0 6px;color:${COLORS.text2};font-size:14px">${esc(lines[1])}</p>
<p style="margin:0;color:${COLORS.text3};font-size:13px">${esc(lines[2])}</p>
</body></html>`;
  return { to, subject, text: lines.join("\n\n"), html };
}
