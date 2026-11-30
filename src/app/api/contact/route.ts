import { validateContact } from "@/lib/contact";
import type { ContactInput } from "@/lib/contact";
import { forwardLead, isIdempotencyKey, isTrap } from "@/lib/leads-api";

const MAX_BODY_BYTES = 20_000;

function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/**
 * Validates the message, then forwards it to the CAPACITY Leads API (server to server, contract v1.1).
 * The browser sends an Idempotency-Key and it is passed on unchanged, so a retry never stores a second copy.
 * Success is returned only when the Leads API answers 200 with { ok: true }. Every other outcome is a failure.
 * For local review of the "sent" screen without calling the API, put CONTACT_DEMO=1 in .env.local and restart
 * `npm run dev`. The flag is ignored in production builds. Do not log the submitted details.
 */
export async function POST(request: Request) {
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > MAX_BODY_BYTES) {
    return Response.json({ ok: false, reason: "too_large" }, { status: 413 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, reason: "invalid" }, { status: 400 });
  }

  const raw = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
  const input: ContactInput = {
    name: str(raw.name),
    email: str(raw.email),
    topic: str(raw.topic),
    message: str(raw.message),
    consent: raw.consent === true,
  };

  const errors = validateContact(input);
  if (Object.keys(errors).length > 0) {
    return Response.json({ ok: false, reason: "invalid", errors }, { status: 400 });
  }

  if (isTrap(raw.hp_check)) {
    return Response.json({ ok: false, reason: "invalid" }, { status: 400 });
  }

  if (process.env.CONTACT_DEMO === "1" && process.env.NODE_ENV !== "production") {
    return Response.json({ ok: true });
  }

  const key = request.headers.get("idempotency-key") ?? "";
  if (!isIdempotencyKey(key)) {
    return Response.json({ ok: false, reason: "invalid" }, { status: 400 });
  }

  const payload = input;

  const result = await forwardLead("contact", payload, key);
  if (result.ok) return Response.json({ ok: true });
  return Response.json(
    { ok: false, reason: result.reason, ...(result.errors ? { errors: result.errors } : {}) },
    { status: result.status },
  );
}
