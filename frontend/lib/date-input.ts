function localDateParts(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function localTimeParts(date: Date): string {
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${hours}:${minutes}`;
}

/** Convert an ISO timestamp to a datetime-local value without losing the user's timezone. */
export function toLocalDateTimeInputValue(value: string | Date | null | undefined): string {
  if (value == null || value === "") return "";
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? "" : `${localDateParts(date)}T${localTimeParts(date)}`;
}

/** Convert a datetime-local wall-clock value to the corresponding UTC ISO timestamp. */
export function localDateTimeInputToIso(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (match == null) throw new RangeError("Invalid datetime-local input value");

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hours = Number(match[4]);
  const minutes = Number(match[5]);
  const date = new Date(year, month - 1, day, hours, minutes, 0, 0);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day ||
    date.getHours() !== hours ||
    date.getMinutes() !== minutes
  ) {
    throw new RangeError("Invalid datetime-local input value");
  }
  return date.toISOString();
}

/** Convert an ISO timestamp to the calendar date shown in the user's locale. */
export function toLocalDateInputValue(value: string | Date | null | undefined): string {
  if (value == null || value === "") return "";
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? "" : localDateParts(date);
}

/** Earliest ETA date: today or the local calendar date when packing occurred. */
export function estimatedDeliveryMinDate(
  packedAt: string | null | undefined,
  now: Date = new Date(),
): string {
  const today = localDateParts(now);
  const packedDate = toLocalDateInputValue(packedAt);
  return packedDate > today ? packedDate : today;
}

/** Convert a YYYY-MM-DD date input value to that day's final local millisecond. */
export function localDateEndOfDayIso(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (match == null) throw new RangeError("Invalid date input value");

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day, 23, 59, 59, 999);

  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    throw new RangeError("Invalid date input value");
  }

  return date.toISOString();
}
