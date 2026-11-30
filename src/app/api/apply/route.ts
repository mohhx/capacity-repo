import { validateApply } from "@/lib/apply";
import type { ApplyInput } from "@/lib/apply";
import { forwardLead, isIdempotencyKey, isTrap } from "@/lib/leads-api";

const MAX_BODY_BYTES = 20_000;

function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function parseRoutes(value: unknown): ApplyInput["routes"] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 10).map((item) => {
    const route = typeof item === "object" && item !== null ? (item as Record<string, unknown>) : {};
    return { from: str(route.from), to: str(route.to) };
  });
}

/**
 * Validates the application, then forwards it to the CAPACITY Leads API (server to server, contract v1.1).
 * The browser sends an Idempotency-Key and it is passed on unchanged, so a retry never stores a second copy.
 * Success is returned only when the Leads API answers 200 with { ok: true }. Every other outcome is a failure.
 * For local review of the "sent" screen without calling the API, put CONTACT_DEMO=1 in .env.local and restart
 * `npm run dev`. The flag is ignored in production builds. Do not log the submitted details.
 */
export async function POST(request: Request) {
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_BODY_BYTES) {
    return Response.json({ ok: false, reason: "too_large" }, { status: 413 });
  }

  let text: string;
  try {
    text = await request.text();
  } catch {
    return Response.json({ ok: false, reason: "invalid" }, { status: 400 });
  }
  if (text.length > MAX_BODY_BYTES) {
    return Response.json({ ok: false, reason: "too_large" }, { status: 413 });
  }

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return Response.json({ ok: false, reason: "invalid" }, { status: 400 });
  }

  const raw = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
  const input: ApplyInput = {
    name: str(raw.name),
    business: str(raw.business),
    dialCode: str(raw.dialCode),
    phone: str(raw.phone),
    email: str(raw.email),
    country: str(raw.country),
    offer: str(raw.offer),
    routes: parseRoutes(raw.routes),
    capacity: str(raw.capacity),
    consent: raw.consent === true,
  };

  const errors = validateApply(input);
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

  const result = await forwardLead("apply", payload, key);
  if (result.ok) return Response.json({ ok: true });
  return Response.json(
    { ok: false, reason: result.reason, ...(result.errors ? { errors: result.errors } : {}) },
    { status: result.status },
  );
}
