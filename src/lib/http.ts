import { NextResponse } from "next/server";
import { ZodError } from "zod";

export type ApiErrorCode =
  | "VALIDATION_FAILED"
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "RATE_LIMITED"
  | "URL_NOT_ALLOWED"
  | "BAD_REQUEST"
  | "INTERNAL";

export class ApiError extends Error {
  status: number;
  code: ApiErrorCode;
  details?: unknown;

  constructor(status: number, code: ApiErrorCode, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }

  static notFound(message = "Not found") {
    return new ApiError(404, "NOT_FOUND", message);
  }
  static forbidden(message = "You do not have access to this resource") {
    return new ApiError(403, "FORBIDDEN", message);
  }
  static unauthenticated(message = "Sign in to continue") {
    return new ApiError(401, "UNAUTHENTICATED", message);
  }
  static conflict(message: string) {
    return new ApiError(409, "CONFLICT", message);
  }
  static badRequest(message: string, details?: unknown) {
    return new ApiError(400, "BAD_REQUEST", message, details);
  }
}

export function requestId(): string {
  return `req_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
}

export function ok<T>(data: T, init?: ResponseInit) {
  return NextResponse.json({ data, meta: { requestId: requestId() } }, init);
}

export function created<T>(data: T) {
  return ok(data, { status: 201 });
}

export function noContent() {
  return new NextResponse(null, { status: 204 });
}

export type ListMeta = {
  page: number;
  perPage: number;
  total: number;
  hasMore: boolean;
  nextCursor?: string | null;
};

export function list<T>(data: T[], meta: ListMeta) {
  return NextResponse.json({ data, meta: { ...meta, requestId: requestId() } });
}

export function fail(error: unknown) {
  if (error instanceof ApiError) {
    return NextResponse.json(
      {
        error: {
          code: error.code,
          message: error.message,
          details: error.details ?? null,
          requestId: requestId(),
        },
      },
      { status: error.status },
    );
  }

  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_FAILED",
          message: "One or more fields are invalid.",
          details: error.issues.map((issue) => ({
            path: issue.path.join("."),
            message: issue.message,
          })),
          requestId: requestId(),
        },
      },
      { status: 422 },
    );
  }

  console.error("[api] unhandled error", error);
  return NextResponse.json(
    {
      error: {
        code: "INTERNAL",
        message: "Something went wrong on our side.",
        requestId: requestId(),
      },
    },
    { status: 500 },
  );
}

export function handler<Args extends unknown[]>(fn: (...args: Args) => Promise<Response>) {
  return async (...args: Args) => {
    try {
      return await fn(...args);
    } catch (error) {
      return fail(error);
    }
  };
}

export function pagination(url: URL, defaultPerPage = 20) {
  const page = Math.max(1, Number(url.searchParams.get("page") ?? 1) || 1);
  const raw = Number(url.searchParams.get("perPage") ?? defaultPerPage) || defaultPerPage;
  const perPage = Math.min(100, Math.max(1, raw));
  return { page, perPage, skip: (page - 1) * perPage, take: perPage };
}
