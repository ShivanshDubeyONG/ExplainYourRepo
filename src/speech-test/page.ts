import { findBanned } from "../game/matching";
import { loadSpeechAssets, type SpeechAssets } from "../speech/assets";
import type { Word } from "../speech/engine";
import type { Transcript } from "../speech/transcriber";
import { TEST_WORDS, type Judgement, type Totals } from "./judge";

export function byId<T extends HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

export function joinWords(words: Word[]): string {
  return words.map((word, i) => (i > 0 && !word.join ? " " : "") + word.text).join("");
}

export async function loadAssetsWithProgress(
  status: HTMLElement,
  bar: HTMLProgressElement,
  maxThreads?: number,
): Promise<SpeechAssets> {
  bar.hidden = false;
  try {
    return await loadSpeechAssets(({ loadedBytes, totalBytes, fromCache }) => {
      bar.max = totalBytes;
      bar.value = loadedBytes;
      status.textContent = fromCache
        ? "Loading the saved speech model…"
        : `Downloading the speech model: ${megabytes(loadedBytes)} of ${megabytes(totalBytes)} MB`;
    }, maxThreads);
  } finally {
    bar.hidden = true;
  }
}

function megabytes(bytes: number): string {
  return (bytes / 1e6).toFixed(1);
}

export function showTranscript(container: HTMLElement, { committed, pending }: Transcript): void {
  const words = [...committed, ...pending];
  const hits = findBanned(words, TEST_WORDS);
  container.replaceChildren(
    ...words.flatMap((word, i) => {
      const struck = hits.some((hit) => i >= hit.firstIndex && i <= hit.lastIndex);
      const element = document.createElement(struck ? "s" : "span");
      element.textContent = word.text;
      if (i >= committed.length) element.classList.add("pending");
      return [i > 0 && !word.join ? " " : "", element];
    }),
  );
}

export function resultsTable(judgements: Judgement[]): HTMLTableElement {
  const table = document.createElement("table");
  addRow(table.createTHead(), "th", ["Sentence", "What it heard", "Result"]);
  const body = table.createTBody();
  for (const judgement of judgements) {
    const { text, problem } = describe(judgement);
    const row = addRow(body, "td", [judgement.sentence.text, judgement.heard || "(nothing)", text]);
    row.classList.toggle("problem", problem);
  }
  return table;
}

export function totalsText({ caught, missed, falseStrikes }: Totals): string {
  return `Caught ${caught} of ${caught + missed}. Missed ${missed}. False strikes ${falseStrikes}.`;
}

function describe({ sentence, caught, falseStrikes }: Judgement): { text: string; problem: boolean } {
  const parts: string[] = [];
  if (sentence.banned) parts.push(`${caught ? "Caught" : "Missed"} “${sentence.banned}”`);
  if (falseStrikes.length) parts.push(`False strike: ${falseStrikes.join(", ")}`);
  return {
    text: parts.join(". ") || "Clean, no strikes",
    problem: falseStrikes.length > 0 || (sentence.banned !== undefined && !caught),
  };
}

function addRow(section: HTMLTableSectionElement, cell: "th" | "td", texts: string[]): HTMLTableRowElement {
  const row = section.insertRow();
  for (const text of texts) {
    const element = document.createElement(cell);
    element.textContent = text;
    row.append(element);
  }
  return row;
}
