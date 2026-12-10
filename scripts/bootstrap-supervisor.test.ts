import assert from "node:assert/strict";
import test from "node:test";
import {
  parseBootstrapConfig,
  parseCountJson,
  sqlString,
} from "./bootstrap-supervisor.ts";

const validEnv: NodeJS.ProcessEnv = {
  BOOTSTRAP_STUDENT_ID: "202600000001",
  BOOTSTRAP_NAME: "  Test Supervisor  ",
  BOOTSTRAP_GENDER: "Female",
  BOOTSTRAP_PASSWORD: "correct horse battery staple",
};

test("parses a valid config (local by default)", () => {
  const config = parseBootstrapConfig(validEnv, []);
  assert.equal(config.studentId, "202600000001");
  assert.equal(config.name, "Test Supervisor");
  assert.equal(config.gender, "female");
  assert.equal(config.remote, false);
});

test("parses --remote", () => {
  assert.equal(parseBootstrapConfig(validEnv, ["--remote"]).remote, true);
});

test("rejects missing env vars by name (without values)", () => {
  assert.throws(
    () => parseBootstrapConfig({}, []),
    /BOOTSTRAP_PASSWORD/,
  );
});

test("rejects bad student_id, gender, short password, unknown arg", () => {
  assert.throws(
    () =>
      parseBootstrapConfig(
        { ...validEnv, BOOTSTRAP_STUDENT_ID: "123" },
        [],
      ),
    /12 digits/,
  );
  assert.throws(
    () => parseBootstrapConfig({ ...validEnv, BOOTSTRAP_GENDER: "x" }, []),
    /male.*female/,
  );
  assert.throws(
    () => parseBootstrapConfig({ ...validEnv, BOOTSTRAP_PASSWORD: "short" }, []),
    /at least 12 characters/,
  );
  assert.throws(() => parseBootstrapConfig(validEnv, ["--prod"]), /Unknown argument/);
});

test("sqlString escapes single quotes", () => {
  assert.equal(sqlString("O'Brien"), "'O''Brien'");
});

test("parseCountJson reads wrangler --json output", () => {
  assert.equal(
    parseCountJson('[{"results":[{"n":1}],"success":true}]'),
    1,
  );
  assert.equal(
    parseCountJson('banner junk\n[{"results":[{"n":0}]}]'),
    0,
  );
});
