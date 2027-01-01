import type { Transcript } from "../speech/transcriber";
import { findBanned, type Hit } from "./matching";

const HOLD_SECONDS = 0.5;
const SAME_MOMENT_SECONDS = 0.6;

export interface Strike {
  banned: string;
  spokenAt: number;
  struckAt: number;
}

interface Candidate {
  banned: string;
  start: number;
  since: number;
}

export class StrikeTracker {
  readonly strikes: Strike[] = [];
  private candidates: Candidate[] = [];

  constructor(private readonly banned: string[]) {}

  update({ committed, pending, heardSeconds }: Transcript): Strike[] {
    const words = [...committed, ...pending];
    const fresh: Strike[] = [];
    const candidates: Candidate[] = [];

    for (const hit of findBanned(words, this.banned)) {
      if (this.strikes.some((strike) => sameMoment(hit, strike.banned, strike.spokenAt))) continue;
      const since =
        this.candidates.find((candidate) => sameMoment(hit, candidate.banned, candidate.start))?.since ?? heardSeconds;
      const isFinal = hit.lastIndex < committed.length;
      if (isFinal || heardSeconds - since >= HOLD_SECONDS) {
        const strike = { banned: hit.banned, spokenAt: hit.start, struckAt: heardSeconds };
        this.strikes.push(strike);
        fresh.push(strike);
      } else {
        candidates.push({ banned: hit.banned, start: hit.start, since });
      }
    }

    this.candidates = candidates;
    return fresh;
  }
}

function sameMoment(hit: Hit, banned: string, start: number): boolean {
  return hit.banned === banned && Math.abs(hit.start - start) < SAME_MOMENT_SECONDS;
}
