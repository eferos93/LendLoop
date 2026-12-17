import { isIsoDate } from "./dates";
import { appError } from "./errors";

/** Trims, collapses inner whitespace runs and enforces length limits. */
export function cleanText(
  value: string,
  field: string,
  { min = 0, max }: { min?: number; max: number },
): string {
  const cleaned = value.replace(/\s+/g, " ").trim();
  if (cleaned.length < min) {
    throw appError("INVALID_INPUT", min <= 1 ? `${field} is required.` : `${field} is too short.`);
  }
  if (cleaned.length > max) {
    throw appError("INVALID_INPUT", `${field} must be at most ${max} characters.`);
  }
  return cleaned;
}

/** Like cleanText, but keeps line breaks (for descriptions and messages). */
export function cleanMultiline(value: string, field: string, max: number): string {
  const cleaned = value
    .replace(/\r\n?/g, "\n")
    .replace(/[^\S\n]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (cleaned.length > max) {
    throw appError("INVALID_INPUT", `${field} must be at most ${max} characters.`);
  }
  return cleaned;
}

export function assertIsoDate(value: string, field = "Date"): void {
  if (!isIsoDate(value)) throw appError("INVALID_INPUT", `${field} must be a valid date.`);
}
