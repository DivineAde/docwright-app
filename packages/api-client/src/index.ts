// A small typed fetch client. Types come from the OpenAPI contract (schema.ts
// is generated; do not edit it).
import type { components } from "./schema";

type S = components["schemas"];
export type User = S["User"];
export type Organization = S["Organization"];
export type Recipient = S["Recipient"];
export type RecipientInput = S["RecipientInput"];
export type Field = S["Field"];
export type FieldType = Field["type"];
export type Page = S["Page"];
export type Doc = S["Document"];
export type DocListItem = S["DocumentListItem"];
export type DocDetail = S["DocumentDetail"];
export type AuditEvent = S["AuditEvent"];
export type VerificationResult = S["VerificationResult"];
export type SigningSession = S["SigningSession"];
export type Template = S["Template"];
export type ApiKey = S["ApiKey"];
export type WebhookEndpoint = S["WebhookEndpoint"];
export type Delivery = S["Delivery"];
export type Billing = S["Billing"];

export class ApiError extends Error {
  constructor(public status: number, public code: string, detail: string) {
    super(detail);
  }
}

export interface ClientOptions {
  baseUrl: string;
  csrf?: () => string | undefined;
  organization?: () => string | undefined;
  fetch?: typeof fetch;
}

export interface RequestOptions {
  body?: unknown;
  signer?: string;
  idempotencyKey?: string;
}

export function createClient(o: ClientOptions) {
  return async function request<T = void>(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, r: RequestOptions = {}): Promise<T> {
    const headers: Record<string, string> = {};
    if (r.body !== undefined) headers["Content-Type"] = "application/json";
    if (r.signer) headers.Authorization = `Signer ${r.signer}`;
    if (r.idempotencyKey) headers["Idempotency-Key"] = r.idempotencyKey;
    const csrf = o.csrf?.();
    if (csrf && method !== "GET") headers["X-CSRF-Token"] = csrf;
    const org = o.organization?.();
    if (org) headers["X-Organization-ID"] = org;
    let res: Response;
    try {
      res = await (o.fetch ?? fetch)(`${o.baseUrl}/v1${path}`, {
        method, headers, credentials: r.signer ? "omit" : "include",
        body: r.body === undefined ? undefined : JSON.stringify(r.body),
      });
    } catch {
      throw new ApiError(0, "NETWORK", "Could not reach the server. Check your connection and try again.");
    }
    const text = await res.text();
    let data: unknown;
    try { data = text ? JSON.parse(text) : undefined; } catch { data = undefined; }
    if (!res.ok) {
      const p = data as { code?: string; detail?: string } | undefined;
      throw new ApiError(res.status, p?.code ?? "UNKNOWN", p?.detail ?? "The request failed. Try again.");
    }
    return data as T;
  };
}
