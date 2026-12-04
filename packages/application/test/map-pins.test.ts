import { deepEqual, equal } from "node:assert/strict";
import { test } from "node:test";
import { approximatePins } from "../src/map-pins";

test("activity markers cannot expose more than two decimals of coordinates", () => {
  const [pin] = approximatePins([
    { id: "a", title: "Local plan", category: "sports", latitude: 17.392855, longitude: 78.473992 },
  ]);
  deepEqual([pin.latitude, pin.longitude], [17.39, 78.47]);
  equal(new URL(pin.image).searchParams.get("w"), "144");
});

test("missing and out-of-range coordinates are omitted without a substitute location", () => {
  const item = { id: "a", title: "Local plan", category: "sports" };
  deepEqual(approximatePins([
    { ...item, latitude: null, longitude: 78.47 },
    { ...item, latitude: 91, longitude: 78.47 },
    { ...item, latitude: 17.39, longitude: NaN },
    { ...item, latitude: 17.39, longitude: Infinity },
  ]), []);
});
