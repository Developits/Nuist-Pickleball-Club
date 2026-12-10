import assert from "node:assert/strict";
import test from "node:test";
import {
  CATEGORIES,
  CATEGORY_FORMAT,
  CATEGORY_LABELS,
  categoryForTeam,
  deriveCategory,
  isCategory,
  isGenderAllowedInCategory,
  type CategoryPlayer,
  type DeriveCategoryInput,
  type Gender,
} from "./category.ts";

const p = (gender: Gender, id?: number): CategoryPlayer =>
  id === undefined ? { gender } : { gender, id };

test("singles derive men's / women's from both players' genders", () => {
  assert.deepEqual(
    deriveCategory({ format: "singles", team1: [p("male")], team2: [p("male")] }),
    { ok: true, category: "mens_singles" },
  );
  assert.deepEqual(
    deriveCategory({
      format: "singles",
      team1: [p("female")],
      team2: [p("female")],
    }),
    { ok: true, category: "womens_singles" },
  );
});

test("mixed singles is rejected (no such category)", () => {
  const result = deriveCategory({
    format: "singles",
    team1: [p("male")],
    team2: [p("female")],
  });
  assert.equal(result.ok, false);
});

test("doubles derive MD / WD / XD from team compositions", () => {
  assert.deepEqual(
    deriveCategory({
      format: "doubles",
      team1: [p("male"), p("male")],
      team2: [p("male"), p("male")],
    }),
    { ok: true, category: "mens_doubles" },
  );
  assert.deepEqual(
    deriveCategory({
      format: "doubles",
      team1: [p("female"), p("female")],
      team2: [p("female"), p("female")],
    }),
    { ok: true, category: "womens_doubles" },
  );
  // Both mixed orderings count as mixed doubles.
  assert.deepEqual(
    deriveCategory({
      format: "doubles",
      team1: [p("male"), p("female")],
      team2: [p("female"), p("male")],
    }),
    { ok: true, category: "mixed_doubles" },
  );
});

test("opponents must form the same category as your team", () => {
  const mismatch = deriveCategory({
    format: "doubles",
    team1: [p("male"), p("male")],
    team2: [p("male"), p("female")],
  });
  assert.equal(mismatch.ok, false);
  if (!mismatch.ok) assert.match(mismatch.message, /single category/);

  const genderMismatch = deriveCategory({
    format: "doubles",
    team1: [p("female"), p("female")],
    team2: [p("male"), p("male")],
  });
  assert.equal(genderMismatch.ok, false);
});

test("team sizes are enforced per format", () => {
  const cases: DeriveCategoryInput[] = [
    { format: "singles", team1: [p("male"), p("male")], team2: [p("male")] },
    { format: "singles", team1: [], team2: [p("male")] },
    { format: "doubles", team1: [p("male")], team2: [p("male"), p("male")] },
    {
      format: "doubles",
      team1: [p("male"), p("male"), p("male")],
      team2: [p("male"), p("male")],
    },
  ];
  for (const input of cases) {
    assert.equal(deriveCategory(input).ok, false);
  }
});

test("duplicate player ids are rejected anywhere in the match", () => {
  const acrossTeams = deriveCategory({
    format: "singles",
    team1: [p("male", 7)],
    team2: [p("male", 7)],
  });
  assert.equal(acrossTeams.ok, false);
  if (!acrossTeams.ok) assert.match(acrossTeams.message, /distinct/);

  const withinTeam = deriveCategory({
    format: "doubles",
    team1: [p("male", 7), p("male", 7)],
    team2: [p("male", 8), p("male", 9)],
  });
  assert.equal(withinTeam.ok, false);

  // Distinct ids (and id-less players) are fine.
  assert.equal(
    deriveCategory({
      format: "singles",
      team1: [p("female", 1)],
      team2: [p("female", 2)],
    }).ok,
    true,
  );
});

test("malformed inputs are rejected, never thrown", () => {
  const badFormat = deriveCategory({
    format: "triples",
    team1: [p("male")],
    team2: [p("male")],
  } as never);
  assert.equal(badFormat.ok, false);

  const badGender = deriveCategory({
    format: "singles",
    team1: [{ gender: "other" }],
    team2: [p("male")],
  } as never);
  assert.equal(badGender.ok, false);

  const missingTeam = deriveCategory({
    format: "doubles",
    team1: [p("male"), p("male")],
  } as never);
  assert.equal(missingTeam.ok, false);
});

test("categoryForTeam derives a single team's category", () => {
  assert.deepEqual(categoryForTeam("singles", [p("female")]), {
    ok: true,
    category: "womens_singles",
  });
  assert.deepEqual(categoryForTeam("doubles", [p("female"), p("male")]), {
    ok: true,
    category: "mixed_doubles",
  });
  assert.equal(categoryForTeam("doubles", [p("male")]).ok, false);
});

test("category guards, labels, and formats are complete", () => {
  for (const category of CATEGORIES) {
    assert.equal(isCategory(category), true);
    assert.ok(CATEGORY_LABELS[category].length > 0);
    assert.ok(["singles", "doubles"].includes(CATEGORY_FORMAT[category]));
  }
  assert.equal(isCategory("mixed_singles"), false);
  assert.equal(isCategory(null), false);
  assert.equal(isCategory(42), false);
  assert.equal(
    CATEGORIES.filter((c) => CATEGORY_FORMAT[c] === "singles").length,
    2,
  );
  assert.equal(
    CATEGORIES.filter((c) => CATEGORY_FORMAT[c] === "doubles").length,
    3,
  );
});

test("per-gender eligibility matrix", () => {
  const expected: Record<string, [boolean, boolean]> = {
    mens_singles: [true, false],
    womens_singles: [false, true],
    mens_doubles: [true, false],
    womens_doubles: [false, true],
    mixed_doubles: [true, true],
  };
  for (const category of CATEGORIES) {
    const [maleOk, femaleOk] = expected[category];
    assert.equal(isGenderAllowedInCategory("male", category), maleOk, category);
    assert.equal(
      isGenderAllowedInCategory("female", category),
      femaleOk,
      category,
    );
  }
});
