import { compact, findBanned, splitWords, variantsOf } from "./matching";
import { BUZZWORDS, DEFAULT_WORDS, OFTEN_MISHEARD, TECH_WORDS } from "./vocabulary";

export const BANNED_COUNT = 5;
const MAX_BUZZWORDS = 3;

const DESCRIPTION_WEIGHT = 5;
const TOPIC_WEIGHT = 5;
const LANGUAGE_WEIGHT = 3;
const SPEAKABLE_TOPIC = /^[a-z]{3,14}(?:-[a-z]{2,14})?$/;
const VAGUE_TOPICS = new Set([
  "awesome",
  "awesome-list",
  "code",
  "demo",
  "example",
  "free",
  "github",
  "hacktoberfest",
  "list",
  "open-source",
  "opensource",
  "portfolio",
  "project",
  "software",
  "tool",
  "tools",
]);

export interface RepoText {
  name: string;
  description: string;
  topics: string[];
  language: string;
  readme: string | null;
}

export type WordSource = "buzzword" | "tech" | "topic" | "default";

export interface BannedWord {
  word: string;
  source: WordSource;
}

export function pickBannedWords(repo: RepoText): BannedWord[] {
  const readme = readableText(repo.readme ?? "");
  const count = (candidates: string[]) => {
    const scores = new Map<string, number>();
    const add = (text: string, weight: number) => {
      const words = splitWords(text).map((word) => ({ text: word, start: 0, end: 0 }));
      for (const { banned } of findBanned(words, candidates)) scores.set(banned, (scores.get(banned) ?? 0) + weight);
    };
    add(readme, 1);
    add(repo.description, DESCRIPTION_WEIGHT);
    for (const topic of repo.topics) add(topic, TOPIC_WEIGHT);
    add(repo.language, LANGUAGE_WEIGHT);
    return [...scores].sort(([, a], [, b]) => b - a).map(([word]) => word);
  };

  const topics = repo.topics
    .filter((topic) => SPEAKABLE_TOPIC.test(topic) && !VAGUE_TOPICS.has(topic))
    .filter((topic) => !topic.split("-").some((part) => OFTEN_MISHEARD.has(part)))
    .map((topic) => topic.replace("-", " "));
  const candidates: BannedWord[] = [
    ...count(Object.keys(BUZZWORDS)).map((word) => ({ word, source: "buzzword" as const })),
    ...count(Object.keys(TECH_WORDS)).map((word) => ({ word, source: "tech" as const })),
    ...topics.map((word) => ({ word, source: "topic" as const })),
    ...DEFAULT_WORDS.map((word) => ({ word, source: "default" as const })),
  ];

  const name = compact(repo.name);
  const nameParts = new Set(splitWords(repo.name.replace(/(\p{Ll})(\p{Lu})/gu, "$1 $2").replace(/[_.]/g, " ")));
  const isInName = (word: string) =>
    variantsOf(word).some((variant) => nameParts.has(variant) || (variant.length > 2 && name.includes(variant)));
  const picked: BannedWord[] = [];
  for (const candidate of candidates) {
    if (picked.length === BANNED_COUNT) break;
    if (candidate.source === "buzzword" && picked.length === MAX_BUZZWORDS) continue;
    if (isInName(candidate.word) || picked.some(({ word }) => overlaps(word, candidate.word))) continue;
    picked.push(candidate);
  }
  return picked;
}

function overlaps(a: string, b: string): boolean {
  const partsOfB = new Set(b.split(/[ -]/).flatMap(variantsOf));
  return variantsOf(a).includes(compact(b)) || a.split(/[ -]/).some((part) => partsOfB.has(part));
}

export function readableText(markdown: string): string {
  return markdown
    .replace(/^(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^\1[^\n]*$|(?![\s\S]))/gm, " ")
    .replace(/<!--[\s\S]*?(?:-->|(?![\s\S]))/g, " ")
    .replace(/<[^<>\n]*>/g, " ")
    .replace(/!\[[^[\]\n]*\]\([^()\n]*\)/g, " ")
    .replace(/\]\([^()\n]*\)/g, " ")
    .replace(/^[ \t]*\[[^[\]\n]+\]:.*$/gm, " ")
    .replace(/\bhttps?:\/\/\S+/g, " ");
}
