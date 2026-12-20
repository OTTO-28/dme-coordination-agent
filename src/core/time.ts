/**
 * Business-hours arithmetic in the patient's time zone.
 *
 * Offices only answer the phone during the working day, so every outbound
 * call and every "they said two days" promise is placed on this calendar.
 */
import { DateTime } from "luxon";
import type { Iso } from "./types";

export const ZONE = "America/Chicago";
const OPEN_HOUR = 9;
const CLOSE_HOUR = 17;

/** Federal holidays that fall inside the demo window. */
const HOLIDAYS = new Set(["2026-12-25", "2027-01-01", "2027-01-18", "2027-02-15"]);

/** Every helper below loops over days, so a value that is not a date must fail here, loudly, and never spin. */
const local = (iso: Iso): DateTime => {
  const dt = DateTime.fromISO(iso, { zone: ZONE });
  if (!dt.isValid) throw new Error(`Not a date: ${JSON.stringify(iso)}`);
  return dt;
};

/** True for a real calendar day written YYYY-MM-DD ("2027-01-13"), false for "Friday" or "2027-02-30". */
export function isCalendarDate(v: unknown): v is string {
  return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && DateTime.fromISO(v, { zone: ZONE }).isValid;
}
const toIso = (dt: DateTime): Iso => dt.toUTC().toISO()!;

function isBusinessDay(dt: DateTime): boolean {
  return dt.weekday <= 5 && !HOLIDAYS.has(dt.toISODate()!);
}

function nextOpening(dt: DateTime): DateTime {
  let day: DateTime = dt.startOf("day").plus({ days: 1 });
  while (!isBusinessDay(day)) day = day.plus({ days: 1 });
  return day.set({ hour: OPEN_HOUR });
}

/** The first moment at or after `iso` when an office is open. */
export function nextBusinessMoment(iso: Iso): Iso {
  const dt = local(iso);
  if (!isBusinessDay(dt) || dt.hour >= CLOSE_HOUR) return toIso(nextOpening(dt));
  if (dt.hour < OPEN_HOUR) return toIso(dt.startOf("day").set({ hour: OPEN_HOUR }));
  return toIso(dt);
}

/** `hours` of open office time after `iso`. */
export function addBusinessHours(iso: Iso, hours: number): Iso {
  let dt: DateTime = local(nextBusinessMoment(iso));
  let minutes = Math.round(hours * 60);
  while (minutes > 0) {
    const close = dt.startOf("day").set({ hour: CLOSE_HOUR });
    const left = Math.floor(close.diff(dt, "minutes").minutes);
    if (minutes < left) return toIso(dt.plus({ minutes }));
    minutes -= left;
    dt = nextOpening(dt);
  }
  return toIso(dt);
}

/** Close of business `days` business days after `iso` (0 = today's close). */
export function endOfBusinessDay(iso: Iso, days: number): Iso {
  let dt: DateTime = local(nextBusinessMoment(iso));
  for (let i = 0; i < days; i++) dt = nextOpening(dt);
  return toIso(dt.startOf("day").set({ hour: CLOSE_HOUR }));
}

/** A given hour on the first business day strictly after the day of `iso`. */
export function nextBusinessDayAt(iso: Iso, hour: number): Iso {
  return toIso(nextOpening(local(iso)).set({ hour }));
}

export function addMinutes(iso: Iso, minutes: number): Iso {
  return toIso(local(iso).plus({ minutes }));
}

export function isoDate(iso: Iso): string {
  return local(iso).toISODate()!;
}

export function yearOf(iso: Iso): number {
  return local(iso).year;
}

export function formatLocal(iso: Iso): string {
  return local(iso).toFormat("ccc d LLL, h:mm a");
}

export function formatDay(iso: Iso): string {
  return local(iso).toFormat("cccc, d LLLL");
}

export const later = (a: Iso, b: Iso): Iso => (a >= b ? a : b);
