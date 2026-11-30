/**
 * Turns the Leads API's field errors into the forms' own error copy, so the wording stays the same as the
 * in-browser checks. Route errors such as "routes.1.to" all show as the form's single routes message.
 */
import { APPLY } from "@/content/apply";
import { CONTACT } from "@/content/contact";
import { EARLY } from "@/content/early-access";
import type { ApplyErrors } from "@/lib/apply";
import type { ContactErrors } from "@/lib/contact";
import type { EarlyErrors } from "@/lib/early-access";

function isOneOf<T extends string>(list: readonly T[], key: string): key is T {
  return (list as readonly string[]).includes(key);
}

const APPLY_SIMPLE = ["name", "business", "email", "country", "offer", "capacity"] as const;

export function mapApplyErrors(api: Record<string, string>): ApplyErrors {
  const { fields, routesError, consentError } = APPLY.form;
  const out: ApplyErrors = {};
  for (const key of Object.keys(api)) {
    if (isOneOf(APPLY_SIMPLE, key)) out[key] = fields[key].error;
    else if (key === "phone" || key === "dialCode") out.phone = fields.phone.error;
    else if (key === "routes" || key.startsWith("routes.")) out.routes = routesError;
    else if (key === "consent") out.consent = consentError;
  }
  return out;
}

const EARLY_SIMPLE = ["name", "business", "email", "country", "route", "need", "frequency"] as const;

export function mapEarlyErrors(api: Record<string, string>): EarlyErrors {
  const { fields, consentError } = EARLY.form;
  const out: EarlyErrors = {};
  for (const key of Object.keys(api)) {
    if (isOneOf(EARLY_SIMPLE, key)) out[key] = fields[key].error;
    else if (key === "phone" || key === "dialCode") out.phone = fields.phone.error;
    else if (key === "consent") out.consent = consentError;
  }
  return out;
}

const CONTACT_SIMPLE = ["name", "email", "topic", "message"] as const;

export function mapContactErrors(api: Record<string, string>): ContactErrors {
  const { fields, consentError } = CONTACT.form;
  const out: ContactErrors = {};
  for (const key of Object.keys(api)) {
    if (isOneOf(CONTACT_SIMPLE, key)) out[key] = fields[key].error;
    else if (key === "consent") out.consent = consentError;
  }
  return out;
}
