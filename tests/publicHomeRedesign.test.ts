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
  assert.match(home, /teasers\.upcoming\.length > 0/);
  assert.match(home, /teasers\.past\.length > 0/);
});

test("guest navigation exposes public sections with reduced-motion-safe scrolling", () => {
  const app = readSrc("App.tsx");
  for (const label of ["Community", "Events", "Gallery", "Courts"]) {
    assert.match(app, new RegExp(label));
  }
  assert.match(app, /scrollIntoView/);
  assert.match(app, /prefers-reduced-motion/);
});

test("public home motion styles are present and respect reduced motion", () => {
  const css = readSrc("index.css");
  assert.match(css, /@keyframes public-reveal/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.match(readSrc("components/PublicHome.tsx"), /data-reveal/);
});
