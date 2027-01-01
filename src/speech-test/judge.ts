import type { Strike } from "../game/strikes";
import sentences from "./sentences.json";

export interface Sentence {
  id: string;
  text: string;
  banned?: string;
}

export interface Judgement {
  sentence: Sentence;
  heard: string;
  caught: boolean;
  falseStrikes: string[];
  delaySeconds?: number;
}

export interface Totals {
  caught: number;
  missed: number;
  falseStrikes: number;
}

export const PASS_MARK = 8;
export const BUZZWORD_SENTENCES: Sentence[] = sentences.buzzword;
export const CLEAN_SENTENCES: Sentence[] = sentences.clean;
export const TEST_WORDS = sentences.buzzword.map((sentence) => sentence.banned);

export function judge(sentence: Sentence, heard: string, strikes: Strike[]): Judgement {
  const caught = strikes.find((strike) => strike.banned === sentence.banned);
  return {
    sentence,
    heard,
    caught: caught !== undefined,
    falseStrikes: strikes.filter((strike) => strike !== caught).map((strike) => strike.banned),
    ...(caught && { delaySeconds: caught.struckAt - caught.spokenAt }),
  };
}

export function total(judgements: Judgement[]): Totals {
  const withBuzzword = judgements.filter(({ sentence }) => sentence.banned);
  const caught = withBuzzword.filter((judgement) => judgement.caught).length;
  return {
    caught,
    missed: withBuzzword.length - caught,
    falseStrikes: judgements.reduce((sum, judgement) => sum + judgement.falseStrikes.length, 0),
  };
}
