import { UserError } from "./errors";

export function text(form: FormData, name: string, label: string, max: number): string {
  const value = optionalText(form, name, label, max);
  if (!value) throw new UserError(`Enter ${label}.`);
  return value;
}

export function optionalText(form: FormData, name: string, label: string, max: number): string | null {
  const raw = form.get(name);
  const value = typeof raw === "string" ? raw.trim() : "";
  if (value.length > max) throw new UserError(`Keep ${label} under ${max + 1} characters.`);
  return value || null;
}

export function wholeNumber(form: FormData, name: string, label: string, min: number, max: number): number {
  const raw = String(form.get(name) ?? "").replace(/[,\s]/g, "");
  const value = Number(raw);
  if (!/^\d{1,9}$/.test(raw) || value < min || value > max) {
    throw new UserError(`Enter ${label} as a whole number from ${min} to ${max.toLocaleString("en-UG")}.`);
  }
  return value;
}

export function oneOf<T extends string>(form: FormData, name: string, label: string, options: readonly T[]): T {
  const value = form.get(name);
  const match = options.find((option) => option === value);
  if (!match) throw new UserError(`Choose ${label}.`);
  return match;
}

/** Only paths on this site, so a crafted link can't send someone elsewhere after signing in. */
export function safePath(value: unknown): string | null {
  return typeof value === "string" && /^\/(?![/\\])[^\s\\]{0,300}$/.test(value) ? value : null;
}

export function isId(value: unknown): value is string {
  return typeof value === "string" && /^[1-9]\d{0,17}$/.test(value);
}

export function id(form: FormData, name: string): string {
  const value = form.get(name);
  if (!isId(value)) throw new UserError("Something is missing from that form. Refresh the page and try again.");
  return value;
}

export function matching(form: FormData, name: string, label: string, pattern: RegExp): string {
  const value = form.get(name);
  if (typeof value !== "string" || !pattern.test(value)) throw new UserError(`Enter ${label}.`);
  return value;
}

/** Accepts 0772 123456, +256 772 123456 and similar; returns 256772123456. */
export function parsePhone(input: string): string {
  const digits = input.replace(/[\s()+-]/g, "");
  const local = digits.replace(/^(256|0)/, "");
  if (!/^\d{9}$/.test(local) || !/^\d+$/.test(digits)) {
    throw new UserError("Enter a Ugandan phone number, such as 0772 123456.");
  }
  return `256${local}`;
}

export function phone(form: FormData, name: string): string {
  return parsePhone(text(form, name, "a phone number", 30));
}

export function optionalPhone(form: FormData, name: string): string | null {
  const value = optionalText(form, name, "the phone number", 30);
  return value && parsePhone(value);
}
