import test from "node:test";
import assert from "node:assert/strict";
import { classifyCamp, distanceMiles } from "./classify.js";

test("online activities can cover any interest", () => {
  assert.equal(classifyCamp({ delivery: "online", tech: true }).status, "eligible");
  assert.equal(classifyCamp({ delivery: "online", tech: false }).status, "eligible");
});

test("local camps use approximate distance and exclude unknown cities", () => {
  assert.equal(classifyCamp({ delivery: "in_person", city: "Berkeley, CA" }).status, "eligible");
  assert.equal(classifyCamp({ delivery: "in_person", city: "Unknown" }).status, "excluded");
  assert.equal(classifyCamp({ delivery: "unknown", city: "San Francisco, CA" }).status, "excluded");
  assert.equal(classifyCamp({ delivery: "in_person", address: "test" }, { test: [34, -118] }).status, "excluded");
  assert.equal(classifyCamp({ delivery: "in_person", address: "test" }, { test: [100, 0] }).status, "excluded");
  assert.equal(distanceMiles([37, -122], [37, -122]), 0);
});
