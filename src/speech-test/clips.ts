import { StrikeTracker } from "../game/strikes";
import { Transcriber } from "../speech/transcriber";
import { BUZZWORD_SENTENCES, CLEAN_SENTENCES, judge, TEST_WORDS, total, type Judgement, type Sentence } from "./judge";
import { byId, joinWords, loadAssetsWithProgress, resultsTable, totalsText } from "./page";
import "./page.css";

const VOICES = ["David", "Zira", "Hazel"];
const WORKERS = 6;
const CHUNK_SAMPLES = 640;
const TRAILING_SILENCE_SAMPLES = 8000;

const status = byId("status");
const runButton = byId<HTMLButtonElement>("run");
const results = byId("results");

runButton.addEventListener("click", () => {
  runButton.disabled = true;
  results.replaceChildren();
  run()
    .catch((error: unknown) => (status.textContent = String(error)))
    .finally(() => (runButton.disabled = false));
});

async function run(): Promise<void> {
  const assets = await loadAssetsWithProgress(status, byId<HTMLProgressElement>("progress"), 1);
  const sentences = [...BUZZWORD_SENTENCES, ...CLEAN_SENTENCES];
  const perVoice: Judgement[][] = VOICES.map(() => []);
  const queue = VOICES.flatMap((_, voice) => sentences.map((_, sentence) => ({ voice, sentence })));
  const clipCount = queue.length;
  let done = 0;
  const showCount = () => (status.textContent = `Checked ${done} of ${clipCount} clips`);
  showCount();

  await Promise.all(
    Array.from({ length: Math.min(WORKERS, Math.ceil(navigator.hardwareConcurrency / 2)) }, async () => {
      const transcriber = await Transcriber.create(assets);
      for (let clip = queue.shift(); clip; clip = queue.shift()) {
        const { voice, sentence } = clip;
        perVoice[voice]![sentence] = await checkClip(transcriber, VOICES[voice]!, sentences[sentence]!);
        done++;
        showCount();
      }
      transcriber.close();
    }),
  );

  results.replaceChildren(
    ...perVoice.flatMap((judgements, i) => {
      const heading = document.createElement("h2");
      heading.textContent = `${VOICES[i]}: ${totalsText(total(judgements))}`;
      const delays = judgements.flatMap(({ delaySeconds }) => delaySeconds ?? []);
      const average = document.createElement("p");
      average.textContent = `Strikes landed ${mean(delays).toFixed(1)} seconds after the word began, on average.`;
      return [heading, average, resultsTable(judgements)];
    }),
  );
  status.textContent = "Done.";
}

async function checkClip(transcriber: Transcriber, voice: string, sentence: Sentence): Promise<Judgement> {
  const pcm = await loadClip(`/test/clips/${voice.toLowerCase()}/${sentence.id}.wav`);
  const tracker = new StrikeTracker(TEST_WORDS);
  transcriber.start((transcript) => tracker.update(transcript));
  for (let start = 0; start < pcm.length; start += CHUNK_SAMPLES) {
    transcriber.push(pcm.slice(start, start + CHUNK_SAMPLES));
  }
  const transcript = await transcriber.finish();
  return judge(sentence, joinWords(transcript.committed), tracker.strikes);
}

async function loadClip(url: string): Promise<Float32Array> {
  const response = await fetch(url);
  if (!response.ok || response.headers.get("content-type")?.includes("html")) {
    throw new Error("Voice clips are missing. Run: npm run clips");
  }
  const audio = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(await response.arrayBuffer());
  const pcm = new Float32Array(audio.length + TRAILING_SILENCE_SAMPLES);
  pcm.set(audio.getChannelData(0));
  return pcm;
}

function mean(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}
