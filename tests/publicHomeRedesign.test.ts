import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

function readSrc(relative: string): string {
  return readFileSync(new URL(`../src/${relative}`, import.meta.url), "utf8");
}

test("public home uses the approved hero and public-court copy", () => {
  const home = readSrc("components/PublicHome.tsx");
  assert.match(home, /YOUR CAMPUS\./);
  assert.match(home, /YOUR COURT\./);
  assert.match(home, /Join NPC/);
  assert.match(home, /Public courts · First come, first served/);
  assert.doesNotMatch(home, /Courts reserved for members/);
});

test("public home has no empty gallery placeholders", () => {
  const home = readSrc("components/PublicHome.tsx");
  assert.doesNotMatch(home, /Coming soon\./);
  assert.match(home, /GALLERY_ITEMS/);
  assert.match(home, /aria-modal="true"/);
});

test("public home provides navigation anchors and conditional content", () => {
  const home = readSrc("components/PublicHome.tsx");
  assert.match(home, /id="community"/);
  assert.match(home, /id="events"/);
  assert.match(home, /id="gallery"/);
  assert.match(home, /id="courts"/);
  assert.ok(home.includes("(teasers?.upcoming.length ?? 0) > 0"));
  assert.match(home, /teasers\.past\.length > 0/);
});

test("events and notices share a responsive grid with a horizontal solo event", () => {
  const updates = readSrc("components/PublicHome.tsx").split('id="events"')[1].split("</section>")[0];
  assert.deepEqual(updates.match(/grid-cols-2/g), ["grid-cols-2"]);
  assert.match(updates, /md:grid-cols-2.*<UpcomingCard.*notices\?\.map/s);
  assert.ok(readSrc("components/PublicHome.tsx").includes("md:only:flex-row"));
});

test("guest navigation exposes public sections with reduced-motion-safe scrolling", () => {
  const app = readSrc("App.tsx");
  for (const label of ["Community", "Events", "Gallery", "Courts"]) {
    assert.match(app, new RegExp(label));
  }
  assert.match(app, /scrollIntoView/);
  assert.match(app, /prefers-reduced-motion/);
});

test("guest navigation follows homepage order and skips absent events", () => {
  const app = readSrc("App.tsx");
  const home = readSrc("components/PublicHome.tsx");
  const ids = ["how", "events", "community", "courts", "gallery"];
  const nav = app.split("const PUBLIC_SECTIONS = [")[1].split("];")[0];
  assert.deepEqual([...nav.matchAll(/id: "(\w+)"/g)].map(m => m[1]), ids);
  assert.deepEqual([...home.matchAll(/<section\b[^>]*\bid="(\w+)"/g)].map(m => m[1]), ids);
  assert.match(readSrc("index.css"), /:not\(:has\(#events\)\).*data-section="events"/);
});

test("gallery closes the page with four previews and a full viewer", () => {
  const home = readSrc("components/PublicHome.tsx");
  assert.ok(home.indexOf('id="gallery"') > home.indexOf('id="past-heading"'));
  assert.doesNotMatch(home, /final-cta-heading|SEE YOU ON THE COURT/);
  assert.ok(home.includes("GALLERY_ITEMS.slice(0, 4)"));
  assert.ok(/setActivePhoto\(0\).*View all photos.*items=\{GALLERY_ITEMS\}/s.test(home));
});

test("public home motion styles are present and respect reduced motion", () => {
  const css = readSrc("index.css");
  assert.match(css, /@keyframes public-reveal/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.match(readSrc("components/PublicHome.tsx"), /data-reveal/);
});
