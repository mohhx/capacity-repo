/**
 * Browser side of a form submission to our own /api routes (never to the Leads API directly).
 * Each logical submission gets one idempotency key. An unchanged retry reuses it, so nothing is stored twice.
 * If the person edits any field, the payload is a new submission and gets a new key.
 */

export type LeadResult =
  | { kind: "sent" }
  | { kind: "invalid"; errors: Record<string, string> }
  | { kind: "rate_limited" }
  | { kind: "failed" };

function newKey(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === "function") return c.randomUUID();
  // randomUUID needs a secure page (https or localhost). This works on any page, such as a phone on the local network.
  const bytes = new Uint8Array(16);
  if (c && typeof c.getRandomValues === "function") c.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function createSubmitter(path: string) {
  let last: { fingerprint: string; key: string } | null = null;

  return async function submit(payload: object, trap: string): Promise<LeadResult> {
    const fingerprint = JSON.stringify(payload);
    const attempt = last && last.fingerprint === fingerprint ? last : { fingerprint, key: newKey() };
    last = attempt;

    try {
      const res = await fetch(path, {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": attempt.key },
        body: JSON.stringify({ ...payload, hp_check: trap }),
      });
      const body = (await res.json().catch(() => null)) as {
        ok?: unknown;
        reason?: unknown;
        errors?: unknown;
      } | null;

      if (res.ok && body?.ok === true) return { kind: "sent" };
      if (res.status === 409) last = null;
      if (res.status === 429) return { kind: "rate_limited" };
      if (res.status === 400 && body?.reason === "invalid" && typeof body.errors === "object" && body.errors) {
        const errors: Record<string, string> = {};
        for (const [key, message] of Object.entries(body.errors)) {
          if (typeof message === "string") errors[key] = message;
        }
        if (Object.keys(errors).length > 0) return { kind: "invalid", errors };
      }
      return { kind: "failed" };
    } catch {
      return { kind: "failed" };
    }
  };
}
