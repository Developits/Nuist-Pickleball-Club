/**
 * Student ID format confirmed 2026-12-10 (PRD §3/§11):
 * exactly 12 digits, first 4 a year 1900–2099 — e.g. `202353080159`.
 */
export const STUDENT_ID_PATTERN = /^(19|20)\d{10}$/;

export function isValidStudentId(value: string): boolean {
  return STUDENT_ID_PATTERN.test(value);
}
