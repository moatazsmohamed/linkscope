export type ApiFailure = {
  code: string;
  message: string;
  details?: Array<{ path: string; message: string }> | null;
};

export class ApiClientError extends Error {
  status: number;
  code: string;
  details: ApiFailure["details"];

  constructor(status: number, failure: ApiFailure) {
    super(failure.message);
    this.status = status;
    this.code = failure.code;
    this.details = failure.details ?? null;
  }

  fieldError(path: string): string | undefined {
    return this.details?.find((d) => d.path === path)?.message;
  }
}

async function parse(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** Typed wrapper around fetch for the browser: unwraps `data`, throws ApiClientError. */
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: {
      "content-type": "application/json",
      ...(init.headers ?? {}),
    },
    credentials: "same-origin",
  });

  const body = (await parse(response)) as
    | { data?: T; error?: ApiFailure }
    | null;

  if (!response.ok || !body || body.error) {
    throw new ApiClientError(response.status, {
      code: body?.error?.code ?? "INTERNAL",
      message: body?.error?.message ?? "Something went wrong. Try again.",
      details: body?.error?.details ?? null,
    });
  }

  return body.data as T;
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiClientError) return error.message;
  if (error instanceof Error) return error.message;
  return "Something went wrong. Try again.";
}
