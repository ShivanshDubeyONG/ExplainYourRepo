import { expect, test } from "vitest";
import { findBanned } from "../src/game/matching";
import type { Word } from "../src/speech/engine";

function say(text: string): Word[] {
  return text.split(" ").map((word, i) => ({ text: word, start: i, end: i + 0.5 }));
}

function bannedIn(text: string, banned: string[]): string[] {
  return findBanned(say(text), banned).map((hit) => hit.banned);
}

test.each(["scale", "Scaling,", "scalable.", "SCALABILITY", "scale-out", "scale's"])("%s counts as scalable", (word) => {
  expect(bannedIn(`it is ${word} today`, ["scalable"])).toEqual(["scalable"]);
});

test.each(["scalar", "escalate", "scaly"])(
  "%s does not count as scalable",
  (word) => {
    expect(bannedIn(`it is ${word} today`, ["scalable"])).toEqual([]);
  },
);

test("a word split in two still counts, once", () => {
  const hits = findBanned(say("a light weight tool"), ["lightweight"]);
  expect(hits).toMatchObject([{ banned: "lightweight", firstIndex: 1, lastIndex: 2, start: 1, end: 2.5 }]);
  expect(bannedIn("a light-weight tool", ["lightweight"])).toEqual(["lightweight"]);
});

test("every mention counts", () => {
  expect(bannedIn("robust and very robust", ["robust"])).toEqual(["robust", "robust"]);
  expect(bannedIn("scale seamless", ["scalable", "seamless"])).toEqual(["scalable", "seamless"]);
});

test("words that are not banned are ignored", () => {
  expect(bannedIn("a seamless robust tool", ["scalable"])).toEqual([]);
});

test("a word without a known family matches itself", () => {
  expect(bannedIn("built with Redis.", ["redis"])).toEqual(["redis"]);
});
