import assert from "node:assert/strict";
import test from "node:test";
import {
  filterNotices,
  filterTournaments,
  validateNoticeForm,
  validateTournamentEditForm,
  validateTournamentForm,
  type TournamentFormValues,
} from "../src/lib/supervisorUi.ts";

function validTournamentForm(
  overrides: Partial<TournamentFormValues> = {},
): TournamentFormValues {
  return {
    title: "Spring Open",
    startsOn: "2027-03-10",
    endsOn: "2027-03-12",
    venue: "Court 1-3",
    announcement: "All welcome",
    courtsCount: "3",
    maxEntries: "",
    oneGameMinutes: "20",
    bestOfThreeMinutes: "60",
    changeoverMinutes: "5",
    categories: [
      { category: "mens_singles", enabled: true, entryCap: "2", deadline: "" },
      { category: "womens_singles", enabled: false, entryCap: "", deadline: "" },
    ],
    ...overrides,
  };
}

test("validateNoticeForm rejects blank and over-limit fields, accepts trimmed values", () => {
  assert.deepEqual(validateNoticeForm({ title: "   ", body: "Body" }), {
    title: "Title is required.",
  });
  assert.deepEqual(validateNoticeForm({ title: "Title", body: "   " }), {
    body: "Body is required.",
  });
  assert.deepEqual(
    validateNoticeForm({ title: "x".repeat(201), body: "y".repeat(5001) }),
    {
      title: "Title must be 200 characters or fewer.",
      body: "Body must be 5000 characters or fewer.",
    },
  );
  assert.deepEqual(validateNoticeForm({ title: " Title ", body: " Body " }), {});
});

test("validateTournamentEditForm checks title, dates, venue and announcement", () => {
  assert.deepEqual(
    validateTournamentEditForm({
      title: " Open ",
      startsOn: "2027-03-10",
      endsOn: "2027-03-12",
      venue: "Court 2",
      announcement: "Updated",
    }),
    {},
  );
  assert.deepEqual(
    validateTournamentEditForm({
      title: "   ",
      startsOn: "2027-02-30",
      endsOn: "2027-03-01",
      venue: "v".repeat(201),
      announcement: "a".repeat(5001),
    }),
    {
      title: "Title is required (1-200 characters).",
      startsOn: "Starts on must be a valid YYYY-MM-DD date.",
      venue: "Venue must be 200 characters or fewer.",
      announcement: "Announcement must be 5000 characters or fewer.",
    },
  );
  assert.deepEqual(
    validateTournamentEditForm({
      title: "Open",
      startsOn: "2027-03-13",
      endsOn: "2027-03-12",
      venue: "",
      announcement: "",
    }),
    { endsOn: "Ends on must be on or after starts on." },
  );
});

test("validateTournamentForm validates numeric bounds and enabled category fields", () => {
  assert.deepEqual(validateTournamentForm(validTournamentForm()), {});

  const disabledInvalid = validTournamentForm({
    categories: [
      { category: "mens_singles", enabled: true, entryCap: "", deadline: "2027-03-01T12:00" },
      { category: "mixed_doubles", enabled: false, entryCap: "0", deadline: "bad" },
    ],
  });
  assert.deepEqual(validateTournamentForm(disabledInvalid), {});

  const invalid = validateTournamentForm(
    validTournamentForm({
      title: " ",
      startsOn: "",
      endsOn: "2027-03-12",
      venue: "v".repeat(201),
      announcement: "a".repeat(5001),
      courtsCount: "0",
      maxEntries: "0",
      oneGameMinutes: "4",
      bestOfThreeMinutes: "481",
      changeoverMinutes: "61",
      categories: [
        { category: "mens_singles", enabled: true, entryCap: "0", deadline: "bad" },
        { category: "mixed_doubles", enabled: false, entryCap: "", deadline: "" },
      ],
    }),
  );
  assert.equal(invalid.title, "Title is required (1-200 characters).");
  assert.equal(invalid.startsOn, "Starts on must be a valid YYYY-MM-DD date.");
  assert.equal(invalid.venue, "Venue must be 200 characters or fewer.");
  assert.equal(invalid.announcement, "Announcement must be 5000 characters or fewer.");
  assert.equal(invalid.courtsCount, "Courts must be a whole number from 1 to 20.");
  assert.equal(invalid.maxEntries, "Max entries per student must be a positive whole number or blank.");
  assert.equal(invalid.oneGameMinutes, "One-game minutes must be a whole number from 5 to 240.");
  assert.equal(invalid.bestOfThreeMinutes, "Best-of-3 minutes must be a whole number from 10 to 480.");
  assert.equal(invalid.changeoverMinutes, "Changeover minutes must be a whole number from 0 to 60.");
  assert.equal(invalid["cap:mens_singles"], "Entry cap must be a positive whole number or blank.");
  assert.equal(invalid["deadline:mens_singles"], "Enter a valid registration deadline.");

  const noCategories = validateTournamentForm(
    validTournamentForm({
      categories: [
        { category: "mens_singles", enabled: false, entryCap: "", deadline: "" },
        { category: "mixed_doubles", enabled: false, entryCap: "", deadline: "" },
      ],
    }),
  );
  assert.equal(noCategories.categories, "Select at least one category.");
});

test("filterTournaments matches title/venue case-insensitively and filters by status", () => {
  const items = [
    { tournament: { title: "Spring Open", venue: "Court 1", status: "draft" }, categories: [] },
    { tournament: { title: "Autumn Cup", venue: "Sports Hall", status: "registration_open" }, categories: [] },
    { tournament: { title: "Summer Social", venue: "Court 2", status: "completed" }, categories: [] },
  ];
  assert.deepEqual(
    filterTournaments(items, "SPRING", "all").map((item) => item.tournament.title),
    ["Spring Open"],
  );
  assert.deepEqual(
    filterTournaments(items, "hall", "all").map((item) => item.tournament.title),
    ["Autumn Cup"],
  );
  assert.deepEqual(
    filterTournaments(items, "", "completed").map((item) => item.tournament.title),
    ["Summer Social"],
  );
  assert.deepEqual(filterTournaments(items, "missing", "all"), []);
  assert.deepEqual(filterTournaments(items, "  ", "all").map((item) => item.tournament.title), [
    "Spring Open",
    "Autumn Cup",
    "Summer Social",
  ]);
});

test("filterNotices matches title/body and preserves input order", () => {
  const notices = [
    { id: 2, title: "Pinned", body: "Court closed", pinned: true },
    { id: 1, title: "Open play", body: "Bring a paddle", pinned: false },
  ];
  assert.deepEqual(
    filterNotices(notices, "PADDLE").map((notice) => notice.id),
    [1],
  );
  assert.deepEqual(
    filterNotices(notices, "closed").map((notice) => notice.id),
    [2],
  );
  assert.deepEqual(filterNotices(notices, " ").map((notice) => notice.id), [2, 1]);
  assert.deepEqual(filterNotices(notices, "missing"), []);
});
