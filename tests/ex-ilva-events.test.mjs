import assert from "node:assert/strict";
import test from "node:test";

import { PLANT_EVENTS } from "../src/lib/ex-ilva-events.ts";

test("events are in order of time, agree with their date and cite a secure source", () => {
  let previous = 1955;
  for (const event of PLANT_EVENTS) {
    assert.ok(event.year >= previous && event.year <= 2026, event.title);
    previous = event.year;
    assert.ok(event.date.endsWith(String(event.year)), `${event.title}: ${event.date}`);
    assert.equal(new URL(event.source.url).protocol, "https:", event.title);
    assert.ok(event.text.trim() && event.source.label.trim(), event.title);
  }
});
