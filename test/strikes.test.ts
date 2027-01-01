import { expect, test } from "vitest";
import { StrikeTracker } from "../src/game/strikes";
import type { Word } from "../src/speech/engine";

const robust = (start: number): Word => ({ text: "robust", start, end: start + 0.4 });

test("a final word strikes at once and only once", () => {
  const tracker = new StrikeTracker(["robust"]);
  expect(tracker.update({ committed: [robust(1)], pending: [], heardSeconds: 2 })).toHaveLength(1);
  expect(tracker.update({ committed: [robust(1.1)], pending: [], heardSeconds: 3 })).toHaveLength(0);
});

test("a pending word strikes only after holding steady", () => {
  const tracker = new StrikeTracker(["robust"]);
  expect(tracker.update({ committed: [], pending: [robust(1)], heardSeconds: 1.5 })).toHaveLength(0);
  expect(tracker.update({ committed: [], pending: [robust(1)], heardSeconds: 1.8 })).toHaveLength(0);
  expect(tracker.update({ committed: [], pending: [robust(1)], heardSeconds: 2 })).toHaveLength(1);
  expect(tracker.update({ committed: [robust(1)], pending: [], heardSeconds: 2.5 })).toHaveLength(0);
});

test("a pending word that disappears starts its wait again", () => {
  const tracker = new StrikeTracker(["robust"]);
  tracker.update({ committed: [], pending: [robust(1)], heardSeconds: 1.5 });
  tracker.update({ committed: [], pending: [], heardSeconds: 1.8 });
  expect(tracker.update({ committed: [], pending: [robust(1)], heardSeconds: 2.1 })).toHaveLength(0);
  expect(tracker.strikes).toHaveLength(0);
});

test("saying the word again later is a second strike", () => {
  const tracker = new StrikeTracker(["robust"]);
  tracker.update({ committed: [robust(1)], pending: [], heardSeconds: 2 });
  expect(tracker.update({ committed: [robust(1), robust(4)], pending: [], heardSeconds: 5 })).toHaveLength(1);
});
