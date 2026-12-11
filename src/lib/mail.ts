import nodemailer, { type Transporter } from "nodemailer";
import { env } from "@/lib/env";

let transporter: Transporter | null = null;

function getTransport(): Transporter | null {
  if (!env.SMTP_HOST) return null;
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } : undefined,
    });
  }
  return transporter;
}

export async function sendMail(input: { to: string; subject: string; text: string }): Promise<void> {
  const transport = getTransport();
  if (!transport) {
    console.info(`[mail] no SMTP configured; would send to=${input.to} subject=${input.subject}`);
    return;
  }
  await transport.sendMail({
    from: env.MAIL_FROM,
    to: input.to,
    subject: input.subject,
    text: input.text,
  });
}

export function resetEmail(link: string): { subject: string; text: string } {
  return {
    subject: "Reset your LinkScope password",
    text: `Someone asked to reset the password for this LinkScope account.\n\nOpen this link within 30 minutes to choose a new password:\n${link}\n\nIf it was not you, ignore this email; your password stays unchanged.`,
  };
}

export function brokenLinkEmail(
  title: string,
  url: string,
  status: number | null,
): { subject: string; text: string } {
  return {
    subject: `LinkScope: "${title}" looks broken`,
    text: `A link you are tracking stopped working.\n\n${title}\n${url}\nLast status: ${status ?? "no response"}\n\nOpen LinkScope to review it.`,
  };
}
