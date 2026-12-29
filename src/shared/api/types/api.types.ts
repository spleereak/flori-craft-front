/* eslint-disable no-undef */
export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface RequestOptions<TBody = unknown> {
  method?: HttpMethod;
  signal?: AbortSignal;
  expectedStatus?: number;
  beforeSend?: () => Promise<void>;
  body?: TBody;
  params?: Record<string, string | number | undefined>;
  headers?: HeadersInit;
  cache?: RequestCache;
  next?: NextFetchRequestConfig;
  revalidate?: number | false;
}
