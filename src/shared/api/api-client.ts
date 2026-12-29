import { RequestOptions } from "./types";

const BASE_URL = process.env.NEXT_PUBLIC_API_URL;

function buildUrl(url: string, params?: RequestOptions["params"]) {
  if (!params) return url;

  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined) query.append(key, String(value));
  });

  return `${url}?${query.toString()}`;
}

async function apiClient<TResponse, TBody = unknown>(
  url: string,
  options: RequestOptions<TBody> = {}
): Promise<TResponse> {
  const {
    method = "GET",
    body,
    params,
    headers,
    cache,
    next,
    revalidate,
    signal,
    expectedStatus,
    beforeSend,
  } = options;

  const fetchCache = cache ?? (method === "GET" ? undefined : "no-store");
  const fetchNext =
    next ??
    (method === "GET" && !cache ? { revalidate: revalidate ?? 60 } : undefined);

  const fullUrl = buildUrl(`${BASE_URL}${url}`, params);

  const requestHeaders = new Headers(headers);
  requestHeaders.set("Content-Type", "application/json");
  if (method !== "GET") {
    const bootstrap = await fetch(`${BASE_URL}/custom_auth/csrf/`, {
      signal,
      credentials: "include",
      cache: "no-store",
      redirect: "error",
    });
    if (!bootstrap.ok) throw new ApiError(bootstrap.status);
    const token = (await bootstrap.json())?.csrfToken;
    if (typeof token !== "string" || !token.trim())
      throw new Error("CSRF unavailable");
    requestHeaders.set("X-CSRFToken", token);
  }

  await beforeSend?.();
  const res = await fetch(fullUrl, {
    signal,
    redirect: "error",
    method,
    body: body ? JSON.stringify(body) : undefined,
    credentials: "include",
    headers: requestHeaders,
    cache: fetchCache,
    next: fetchNext,
  });

  if (
    !res.ok ||
    (expectedStatus !== undefined && res.status !== expectedStatus)
  ) {
    let data: unknown;
    try {
      data = await res.json();
    } catch {
      data = undefined;
    }
    throw new ApiError(res.status, data);
  }

  return res.json() as Promise<TResponse>;
}

export class ApiError extends Error {
  readonly status: number;
  readonly responseBody: unknown;

  constructor(status: number, responseBody?: unknown) {
    super(`HTTP ${status}`);
    this.status = status;
    this.responseBody = responseBody;
  }
}

export default apiClient;
