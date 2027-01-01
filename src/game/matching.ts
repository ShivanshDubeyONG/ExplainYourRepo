import type { Word } from "../speech/engine";
import { BUZZWORDS, TECH_WORDS } from "./vocabulary";

export interface Hit {
  banned: string;
  firstIndex: number;
  lastIndex: number;
  start: number;
  end: number;
}

interface Token {
  text: string;
  index: number;
}

export function variantsOf(word: string): string[] {
  const base = compact(word);
  return [...new Set([base, ...(BUZZWORDS[word] ?? [...inflect(base), ...(TECH_WORDS[word] ?? [])])])];
}

export function findBanned(words: Word[], banned: string[]): Hit[] {
  const lookup = new Map<string, string>();
  for (const word of banned) {
    for (const variant of variantsOf(word)) lookup.set(variant, word);
  }

  const tokens = words.flatMap(toTokens);
  const hits: Hit[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]!;
    const next = tokens[i + 1];
    const single = lookup.get(token.text);
    const pair = next && !lookup.has(next.text) ? lookup.get(token.text + next.text) : undefined;
    const match = single ?? pair;
    if (!match) continue;
    const last = single ? token : next!;
    hits.push({
      banned: match,
      firstIndex: token.index,
      lastIndex: last.index,
      start: words[token.index]!.start,
      end: words[last.index]!.end,
    });
    if (!single) i++;
  }
  return hits;
}

export function compact(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}

export function splitWords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/\b(?:\p{L}\.){2,}/gu, (initials) => initials.replaceAll(".", ""))
    .split(/[^\p{L}\p{N}']+/u)
    .map((part) => part.replace(/'s$/, "").replaceAll("'", ""))
    .filter(Boolean);
}

function toTokens(word: Word, index: number): Token[] {
  return splitWords(word.text).map((text) => ({ text, index }));
}

function inflect(word: string): string[] {
  const stem = word.replace(/e$/, "");
  const forms = [`${word}s`, `${word}es`, `${stem}ed`, `${stem}ing`];
  return word.endsWith("y") ? [...forms, `${word.slice(0, -1)}ies`, `${word.slice(0, -1)}ied`] : forms;
}
