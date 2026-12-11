import { ApiError } from "@/lib/http";
import { getSession, type SessionUser } from "./session";

export async function requireUser(): Promise<{ user: SessionUser; sessionId: string }> {
  const session = await getSession();
  if (!session) throw ApiError.unauthenticated();
  return session;
}

export async function requireAdmin(): Promise<{ user: SessionUser; sessionId: string }> {
  const session = await requireUser();
  if (session.user.role !== "ADMIN") throw ApiError.forbidden("Admins only.");
  return session;
}
