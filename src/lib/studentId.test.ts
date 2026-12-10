import assert from "node:assert/strict";
import test from "node:test";
import { isValidStudentId } from "./studentId.ts";

test("accepts 12-digit IDs starting with a 1900–2099 year", () => {
  assert.equal(isValidStudentId("202353080159"), true);
  assert.equal(isValidStudentId("199900000001"), true);
  assert.equal(isValidStudentId("209900000001"), true);
});

test("rejects malformed IDs", () => {
  assert.equal(isValidStudentId("20235308015"), false); // 11 digits
  assert.equal(isValidStudentId("2023530801599"), false); // 13 digits
  assert.equal(isValidStudentId("189900000001"), false); // year < 1900
  assert.equal(isValidStudentId("210000000001"), false); // year > 2099
  assert.equal(isValidStudentId("20235308015a"), false); // letters
  assert.equal(isValidStudentId(" 202353080159"), false); // leading space
  assert.equal(isValidStudentId(""), false);
});
