import { refreshSession, shouldRefreshFor } from "./session-refresh";

export type ApiErrorKind =
  | "network"
  | "validation"
  | "unauthorized"
  | "server"
  | "http";

export class ApiClientError extends Error {
  constructor(
    message: string,
    readonly kind: ApiErrorKind,
    readonly status?: number,
    readonly code?: string,
    readonly validationMessages: string[] = [],
    readonly responseBody?: unknown,
  ) {
    super(message);
    this.name = "ApiClientError";
  }
}

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

function getErrorKind(status: number): ApiErrorKind {
  if (status === 400 || status === 422) return "validation";
  if (status === 401 || status === 403) return "unauthorized";
  if (status >= 500) return "server";
  return "http";
}

function getErrorMessage(body: unknown, fallback: string): string {
  if (!body || typeof body !== "object" || !("message" in body)) {
    return fallback;
  }

  const { message } = body;
  if (typeof message === "string" && message.length > 0) return message;
  if (Array.isArray(message) && message.every((item) => typeof item === "string")) {
    return message.join(", ");
  }
  return fallback;
}

/**
 * Sends the request with the session cookies. When the 15-minute access cookie
 * has expired (401), renews it once through /auth/refresh and retries.
 */
export async function fetchWithSession(
  path: string,
  options: RequestInit,
): Promise<Response> {
  const baseUrl = API_BASE_URL.replace(/\/+$/, "");
  const send = () =>
    fetch(`${baseUrl}/api/v1${path}`, { ...options, credentials: "include" });

  try {
    const response = await send();
    if (response.status !== 401 || !shouldRefreshFor(path)) return response;
    if (!(await refreshSession())) return response;
    return await send();
  } catch {
    throw new ApiClientError(
      "Can't reach the server. Check your connection and try again.",
      "network",
    );
  }
}

async function apiRequest<T>(path: string, options: RequestInit): Promise<T> {
  const response = await fetchWithSession(path, options);

  let responseBody: unknown;
  try {
    responseBody = await response.json();
  } catch {
    responseBody = null;
  }

  if (!response.ok) {
    throw new ApiClientError(
      getErrorMessage(responseBody, `Request failed (${response.status}).`),
      getErrorKind(response.status),
      response.status,
      responseBody && typeof responseBody === "object" &&
        "code" in responseBody && typeof responseBody.code === "string"
        ? responseBody.code
        : undefined,
      responseBody && typeof responseBody === "object" &&
        "message" in responseBody && Array.isArray(responseBody.message)
        ? responseBody.message.filter((message): message is string => typeof message === "string")
        : [],
      responseBody,
    );
  }

  if (responseBody === null) {
    throw new ApiClientError(
      "The server returned an invalid response.",
      "server",
      response.status,
    );
  }

  return responseBody as T;
}

export async function apiGet<T>(path: string, options?: { cache?: RequestCache }): Promise<T> {
  return apiRequest<T>(path, { method: "GET", ...options });
}

export async function apiPost<T>(path: string, body: unknown): Promise<T> {
  return apiRequest<T>(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export async function apiPatch<T>(path: string, body: unknown): Promise<T> {
  return apiRequest<T>(path, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export async function apiPostMultipart<T>(
  path: string,
  body: FormData,
): Promise<T> {
  return apiRequest<T>(path, {
    method: "POST",
    body,
  });
}

export async function apiPut<T>(path: string, body: unknown): Promise<T> {
  return apiRequest<T>(path, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export async function apiDelete<T>(path: string, body?: unknown): Promise<T> {
  return apiRequest<T>(path, body === undefined ? { method: "DELETE" } : {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export async function apiGetFile(
  path: string,
): Promise<{ blob: Blob; filename: string | null }> {
  const response = await fetchWithSession(path, { method: "GET" });

  if (!response.ok) {
    let responseBody: unknown;
    try {
      responseBody = await response.json();
    } catch {
      responseBody = null;
    }

    throw new ApiClientError(
      getErrorMessage(responseBody, `Request failed (${response.status}).`),
      getErrorKind(response.status),
      response.status,
      responseBody && typeof responseBody === "object" &&
        "code" in responseBody && typeof responseBody.code === "string"
        ? responseBody.code
        : undefined,
    );
  }

  try {
    const blob = await response.blob();
    const disposition = response.headers.get("content-disposition");
    const filename =
      disposition?.match(/filename="([^"]+)"/i)?.[1] ?? null;
    return { blob, filename };
  } catch {
    throw new ApiClientError(
      "The server returned an invalid file response.",
      "server",
      response.status,
    );
  }
}
