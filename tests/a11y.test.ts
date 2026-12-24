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

test("shared named delete dialog is accessible and used by supervisor views", () => {
  const dialog = readSrc("components/ConfirmDeleteDialog.tsx");
  assert.match(dialog, /role="dialog"/);
  assert.match(dialog, /aria-modal="true"/);
  assert.match(dialog, /aria-labelledby=/);
  assert.match(dialog, /aria-describedby=/);
  assert.match(dialog, /Escape/);
  assert.match(dialog, /\.focus\(\)/);
  assert.match(dialog, /event\.key === "Tab"/);

  const tournaments = readSrc("components/SupervisorTournaments.tsx");
  const notices = readSrc("components/NoticesManager.tsx");
  assert.doesNotMatch(tournaments, /window\.confirm/);
  assert.doesNotMatch(notices, /window\.confirm/);
  assert.match(tournaments, /ConfirmDeleteDialog/);
  assert.match(notices, /ConfirmDeleteDialog/);
  assert.match(tournaments, /Delete draft tournament/);
  assert.match(notices, /Delete notice/);
});

test("supervisor views expose search, validation and recovery controls", () => {
  const tournaments = readSrc("components/SupervisorTournaments.tsx");
  assert.match(tournaments, /Search tournaments/);
  assert.match(tournaments, /filterTournaments\(/);
  assert.match(tournaments, /statusFilter/);
  assert.match(tournaments, /Clear filters/);
  assert.match(tournaments, /aria-invalid=/);
  assert.match(tournaments, /aria-describedby=/);
  assert.match(tournaments, /role="alert"/);
  assert.match(tournaments, /Retry save/);
  assert.match(tournaments, /createKnownIdsRef/);
  assert.match(tournaments, /validateTournamentForm\(/);
  assert.match(tournaments, /validateTournamentEditForm\(/);
  assert.match(tournaments, /role="status"/);
  assert.match(tournaments, /editTriggerRefs/);
  assert.match(tournaments, /Escape/);
  assert.match(tournaments, /Edit/);

  const notices = readSrc("components/NoticesManager.tsx");
  assert.match(notices, /Search notices/);
  assert.match(notices, /filterNotices\(/);
  assert.match(notices, /aria-invalid=/);
  assert.match(notices, /aria-describedby=/);
  assert.match(notices, /Retry publish/);
  assert.match(notices, /Retry save/);
  assert.match(notices, /createKnownIdsRef/);
  assert.match(notices, /validateNoticeForm\(/);
  assert.match(notices, /role="status"/);
  assert.match(notices, /editTriggerRefs/);
  assert.match(notices, /Escape/);
});

test("supervisor conflict messages persist after reloading the list", () => {
  const src = readSrc("components/SupervisorTournaments.tsx");
  assert.ok(
    (src.match(/await load\(\);\s*setError\(/g) ?? []).length >= 2,
    "both edit and delete 409 handlers must reload before setting the visible conflict message",
  );
});

test("long unbroken supervisor content is constrained and can wrap", () => {
  for (const file of ["components/SupervisorTournaments.tsx", "components/NoticesManager.tsx"]) {
    const src = readSrc(file);
    assert.match(src, /min-w-0/, `${file} needs min-w-0 constraints`);
    assert.match(src, /overflow-wrap:anywhere/, `${file} needs anywhere wrapping for unbroken text`);
  }
});

test("200% zoom constraints keep header, headings and audit list wrapping", () => {
  assert.match(readSrc("App.tsx"), /flex-wrap items-center justify-between/);
  const audit = readSrc("components/AuditLog.tsx");
  assert.match(audit, /min-w-0/);
  assert.match(audit, /overflow-wrap:anywhere/);
  assert.match(
    readSrc("components/SupervisorTournaments.tsx"),
    /overflow-wrap:anywhere/,
  );
  assert.match(readSrc("components/NoticesManager.tsx"), /overflow-wrap:anywhere/);
});

test("App redirects non-supervisors away from the supervisor view", () => {
  const app = readSrc("App.tsx");
  assert.match(app, /sessionChecked/);
  assert.match(app, /view === "supervisor"/);
  assert.match(app, /user\?\.role !== "supervisor"/);
  assert.match(app, /replaceState\(null, "", "#\/home"\)/);
  assert.match(app, /setView\("home"\)/);
  assert.match(app, /view === "supervisor" && user\?\.role === "supervisor"/);
});
