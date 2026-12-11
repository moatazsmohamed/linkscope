import { db } from "@/lib/db";
import { handler, ok } from "@/lib/http";
import { randomToken } from "@/lib/auth/password";
import { clientIp, hashToken } from "@/lib/auth/session";
import { rateLimit } from "@/lib/rate-limit";
import { sendMail, resetEmail } from "@/lib/mail";
import { env } from "@/lib/env";
import { forgotPasswordSchema } from "@/lib/validation/schemas";

const MESSAGE = "If that address has an account, a reset link is on its way.";

export const POST = handler(async (request: Request) => {
  const { email } = forgotPasswordSchema.parse(await request.json());
  const ip = clientIp(request.headers) ?? "unknown";
  await rateLimit(`forgot:ip:${ip}`, 5, 3600);
  await rateLimit(`forgot:email:${email}`, 3, 3600);

  const user = await db.user.findUnique({ where: { email } });
  if (user && user.status === "ACTIVE") {
    const token = randomToken(32);
    await db.token.create({
      data: {
        userId: user.id,
        type: "PASSWORD_RESET",
        tokenHash: hashToken(token),
        expiresAt: new Date(Date.now() + 30 * 60 * 1000),
      },
    });
    const link = `${env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "")}/reset-password/${token}`;
    await sendMail({ to: user.email, ...resetEmail(link) }).catch((error) => {
      console.error("[mail] reset email failed", error);
    });
  }

  return ok({ message: MESSAGE });
});
