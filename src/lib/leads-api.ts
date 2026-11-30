/**
 * Server side only. Forwards a validated form submission to the CAPACITY Leads API (integration contract v1.1).
 * The shared key stays in environment variables and is never sent to the browser. Form contents are never logged.
 */

export type LeadKind = "apply" | "early-access" | "contact";

export type ForwardResult =
  | { ok: true }
  | { ok: false; status: number; reason: string; errors?: Record<string, string> };

const TIMEOUT_MS = 10_000;
const KEY_PATTERN = /^[A-Za-z0-9_-]{8,100}$/;

/** The contract asks for 8 to 100 characters. A UUID fits. */
export function isIdempotencyKey(value: string): boolean {
  return KEY_PATTERN.test(value);
}

/** The hidden "hp_check" field must stay empty. Real visitors never see it. */
export function isTrap(value: unknown): boolean {
  return typeof value === "string" && value.trim() !== "";
}

function onlyStrings(value: unknown): Record<string, string> | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const out: Record<string, string> = {};
  for (const [key, message] of Object.entries(value)) {
    if (typeof message === "string") out[key] = message;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/** Success only when the Leads API answers 200 with { ok: true }. Every other outcome is a failure. */
export async function forwardLead(
  kind: LeadKind,
  payload: object,
  idempotencyKey: string,
): Promise<ForwardResult> {
  const base = process.env.CAPACITY_LEADS_API_URL?.trim().replace(/\/+$/, "");
  const siteKey = process.env.SITE_API_KEY?.trim();
  if (!base || !siteKey) return { ok: false, status: 503, reason: "not_configured" };

  let res: Response;
  try {
    res = await fetch(`${base}/api/${kind}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Site-Key": siteKey,
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify(payload),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    console.error(`[leads-api] ${kind}: could not reach the Leads API`);
    return { ok: false, status: 502, reason: "unreachable" };
  }

  const body = (await res.json().catch(() => null)) as {
    ok?: unknown;
    reason?: unknown;
    errors?: unknown;
  } | null;

  if (res.status === 200 && body?.ok === true) return { ok: true };
  if (res.status === 400 && body?.reason === "invalid") {
    return { ok: false, status: 400, reason: "invalid", errors: onlyStrings(body.errors) };
  }
  if (res.status === 429) return { ok: false, status: 429, reason: "rate_limited" };
  if (res.status === 409) return { ok: false, status: 409, reason: "idempotency_conflict" };

  const upstreamReason = typeof body?.reason === "string" ? body.reason : "";
  console.error(`[leads-api] ${kind}: upstream answered ${res.status} ${upstreamReason}`.trim());
  return { ok: false, status: 502, reason: "upstream_error" };
}
