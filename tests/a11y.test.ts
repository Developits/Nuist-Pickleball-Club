import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

function readSrc(relative: string): string {
  return readFileSync(new URL(`../src/${relative}`, import.meta.url), "utf8");
}

test("global focus visibility and reduced-motion support are present", () => {
  const css = readSrc("index.css");
  assert.match(css, /:focus-visible/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
});

test("live regions announce scores and form feedback", () => {
  // Referee scoreboard updates are announced politely.
  assert.match(readSrc("components/RefereeScoring.tsx"), /aria-live="polite"/);
  // Broadcast score lines on the tournament page are live regions too.
  assert.match(readSrc("components/Tournaments.tsx"), /aria-live="polite"/);
  // Form errors/notices use alert/status roles.
  const forms = readSrc("components/AuthForms.tsx");
  assert.match(forms, /role="alert"/);
  assert.match(forms, /role="status"/);
});

test("placeholder and muted text meet contrast-friendly slate-500", () => {
  for (const file of ["components/AuthForms.tsx", "components/Challenges.tsx"]) {
    assert.ok(
      !readSrc(file).includes("placeholder:text-slate-400"),
      `${file} should not use slate-400 placeholder text`,
    );
  }
});

test("form controls are labelled", () => {
  const forms = readSrc("components/AuthForms.tsx");
  assert.match(forms, /htmlFor=\{id\}/);
  assert.match(forms, /<label htmlFor=\{id\}/);
});

// Found on a real Honor 90 Pro recording (T-902): the header row
// overflowed phone widths, clipping nav items and allowing horizontal
// page pan. The header must wrap instead of overflowing.
test("mobile shell: single-row header + bottom tab bar (no wrapped nav, no footer nav)", () => {
  const app = readSrc("App.tsx");
  // Primary navigation lives in the bottom tab bar on mobile; the header is
  // a single row and the footer carries no duplicate nav buttons.
  assert.match(app, /aria-label="Mobile"/);
  assert.match(app, /whitespace-nowrap/);
  assert.doesNotMatch(app, /aria-label="Footer"/);
  assert.match(readSrc("index.css"), /overflow-x:\s*clip/);
});
