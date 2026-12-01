import test from "node:test";
import assert from "node:assert/strict";
import { birthDateDisplay, birthDateISO } from "../src/birth-date";

test("Indian DOB format converts without UTC timezone conversion", () => {
  assert.equal(birthDateISO("01-12-2000"), "2000-12-01");
  assert.equal(birthDateISO("29-02-2000"), "2000-02-29");
  for (const value of ["29-02-2001", "31-04-2000", "00-01-2000", "01-13-2000", "2000-12-01", "1-2-2000", ""]) assert.equal(birthDateISO(value), null);
});

test("saved DOB displays in Indian format without locale-dependent parsing", () => {
  assert.equal(birthDateDisplay("2000-12-01"), "01-12-2000");
  assert.equal(birthDateDisplay("2000-02-29"), "29-02-2000");
  for (const value of ["2001-02-29", "2000-04-31", "", "01-12-2000", "2000-12-01T00:00:00Z"]) assert.equal(birthDateDisplay(value), "");
});
