import { expect, test } from "vitest";
import { findBanned, variantsOf } from "../src/game/matching";
import { BUZZWORDS, DEFAULT_WORDS, TECH_WORDS } from "../src/game/vocabulary";
import { pickBannedWords, readableText, type RepoText } from "../src/game/words";

function repo(overrides: Partial<RepoText>): RepoText {
  return { name: "zzz", description: "", topics: [], language: "", readme: "", ...overrides };
}

const words = (overrides: Partial<RepoText>) => pickBannedWords(repo(overrides)).map(({ word }) => word);

test("buzzwords come first, then tech words, then defaults", () => {
  const picked = pickBannedWords(
    repo({ readme: "A python parser. Python is used for a robust, scalable python parser that scales.", topics: ["astronomy"] }),
  );
  expect(picked).toEqual([
    { word: "scalable", source: "buzzword" },
    { word: "robust", source: "buzzword" },
    { word: "python", source: "tech" },
    { word: "parser", source: "tech" },
    { word: "astronomy", source: "topic" },
  ]);
});

test("at most 3 buzzwords, so the repo's tech words get a place", () => {
  const readme = "robust robust seamless seamless scalable scalable powerful modern flexible. A python parser.";
  expect(words({ readme })).toEqual(["robust", "seamless", "scalable", "python", "parser"]);
});

test("the default list fills in when a repo has no tech words", () => {
  const picked = pickBannedWords(repo({ readme: "robust robust modern modern elegant elegant powerful flexible" }));
  expect(picked.map(({ source }) => source)).toEqual(["buzzword", "buzzword", "buzzword", "default", "default"]);
  expect(new Set(picked.map(({ word }) => word)).size).toBe(5);
});

test.each([null, "", "# 你好\n这是一个项目"])("a missing or unreadable README falls back to the default list", (readme) => {
  expect(words({ readme })).toEqual(DEFAULT_WORDS.slice(0, 5));
});

test.each([
  ["react", "React is a library. react react"],
  ["React-Native", "react robust"],
  ["python_parser", "A python parser"],
  ["upscaler", "It can scale and scale. scalable"],
  ["command-line", "A command line tool"],
  ["api", "An API for an api"],
  ["next.js", "javascript react"],
  ["myJS", "javascript react"],
])("never bans any part of the name %s", (name, readme) => {
  const picked = words({ name, readme, topics: [name.toLowerCase()] });
  expect(picked).toHaveLength(5);
  const spokenName = name.replace("JS", " JS").split(/[-_. ]/).map((text) => ({ text, start: 0, end: 0 }));
  expect(findBanned(spokenName, picked)).toEqual([]);
});

test("always picks 5 different words that don't overlap", () => {
  const picked = words({ topics: ["speech", "speech-recognition", "machine-learning", "ml", "javascript", "js"] });
  expect(picked).toHaveLength(5);
  expect(picked).toContain("machine learning");
  expect(picked).toContain("speech");
  expect(picked).not.toContain("speech recognition");
  expect(new Set(picked.flatMap(variantsOf)).size).toBe(picked.flatMap(variantsOf).length);
});

test("words the speech engine often mishears are never picked", () => {
  const picked = words({ readme: "redis graphql svelte cache", topics: ["redis", "redis-cluster", "kubernetes"] });
  expect(picked).toEqual(DEFAULT_WORDS.slice(0, 5));
});

test.each([
  ["sql", "a sequel part"],
  ["postgres", "a post-grass part"],
  ["api", "an A.P.I. part"],
])("%s is caught however it is written down", (word, heard) => {
  const spoken = heard.split(" ").map((text) => ({ text, start: 0, end: 0 }));
  expect(findBanned(spoken, [word]).map(({ banned }) => banned)).toEqual([word]);
});

test("topics that are vague, unspeakable or hostile are skipped", () => {
  const topics = ["hacktoberfest", "k8s", "x", "<img src=x onerror=alert(1)>", "a-b-c-d", "日本語"];
  expect(words({ topics })).toEqual(DEFAULT_WORDS.slice(0, 5));
});

test("code, links and HTML don't count as README words", () => {
  const text = readableText(
    [
      "Hello [docs](https://robust.dev/seamless) ![robust](robust.png)",
      '<a href="seamless">shown</a> <!-- robust\nseamless -->',
      "```js",
      "const robust = seamless;",
      "```",
      "[ref]: https://robust.dev",
      "bye https://seamless.dev",
      "~~~",
      "robust",
    ].join("\n"),
  );
  expect(text).toMatch(/Hello \[docs/);
  expect(text).toMatch(/shown/);
  expect(text).toMatch(/bye/);
  expect(text).not.toMatch(/robust|seamless/);
});

test.each(["<", "<!--", "```\n", "![", "](", "[a", " \n", "a.", "'", "~~~\n`"])(
  "a hostile README made of %j is handled quickly",
  (piece) => {
    const started = performance.now();
    expect(words({ readme: piece.repeat(50_000 / piece.length) })).toHaveLength(5);
    expect(performance.now() - started).toBeLessThan(500);
  },
);

test("no form of a word belongs to two banned words", () => {
  const owners = new Map<string, string>();
  for (const word of [...Object.keys(BUZZWORDS), ...Object.keys(TECH_WORDS)]) {
    for (const variant of variantsOf(word)) {
      expect(owners.get(variant), `${variant} in ${word}`).toBeUndefined();
      owners.set(variant, word);
    }
  }
});
