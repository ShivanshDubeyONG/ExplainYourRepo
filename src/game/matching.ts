import type { Word } from "../speech/engine";

export const BUZZWORDS: Record<string, string[]> = {
  scalable: ["scale", "scales", "scaled", "scaling", "scalable", "scalably", "scalability"],
  seamless: ["seamless", "seamlessly", "seamlessness"],
  robust: ["robust", "robustly", "robustness"],
  leverage: ["leverage", "leverages", "leveraged", "leveraging"],
  innovative: [
    "innovate",
    "innovates",
    "innovated",
    "innovating",
    "innovative",
    "innovatively",
    "innovation",
    "innovations",
    "innovator",
    "innovators",
  ],
  intuitive: ["intuitive", "intuitively", "intuitiveness"],
  efficient: ["efficient", "efficiently", "efficiency", "efficiencies"],
  lightweight: ["lightweight"],
  streamline: ["streamline", "streamlines", "streamlined", "streamlining"],
  comprehensive: ["comprehensive", "comprehensively", "comprehensiveness"],
};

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

export function findBanned(words: Word[], banned: string[]): Hit[] {
  const lookup = new Map<string, string>();
  for (const word of banned) {
    for (const variant of BUZZWORDS[word] ?? [word]) lookup.set(variant, word);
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

function toTokens(word: Word, index: number): Token[] {
  return word.text
    .toLowerCase()
    .split(/[^\p{L}\p{N}']+/u)
    .map((part) => part.replace(/'s$/, "").replaceAll("'", ""))
    .filter(Boolean)
    .map((text) => ({ text, index }));
}
