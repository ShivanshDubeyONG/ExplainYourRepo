import { StrikeTracker } from "../game/strikes";
import { explainMicrophoneError, openMicrophone, type Microphone } from "../speech/microphone";
import { Transcriber, type Transcript } from "../speech/transcriber";
import {
  BUZZWORD_SENTENCES,
  CLEAN_SENTENCES,
  judge,
  PASS_MARK,
  TEST_WORDS,
  total,
  type Judgement,
  type Sentence,
} from "./judge";
import { byId, joinWords, loadAssetsWithProgress, resultsTable, showTranscript, totalsText } from "./page";
import { encodeWav } from "./wav";
import "./page.css";

const [b1, b2, b3, b4, b5, b6, b7, b8, b9, b10] = BUZZWORD_SENTENCES;
const [c1, c2, c3, c4, c5] = CLEAN_SENTENCES;
const SENTENCES = [b1, b2, c1, b3, b4, c2, b5, b6, c3, b7, b8, c4, b9, b10, c5] as Sentence[];
const SILENT_PEAK = 0.01;
const TAIL_MS = 400;

const status = byId("status");
const setup = byId("setup");
const startButton = byId<HTMLButtonElement>("start");
const level = byId<HTMLMeterElement>("level");
const voiceTest = byId("voice-test");
const position = byId("position");
const sentenceText = byId("sentence");
const recordButton = byId<HTMLButtonElement>("record");
const redoButton = byId<HTMLButtonElement>("redo");
const nextButton = byId<HTMLButtonElement>("next");
const heard = byId("heard");
const results = byId("results");
const freeTalk = byId("free-talk");
const talkButton = byId<HTMLButtonElement>("talk");
const talkTranscript = byId("talk-transcript");

let transcriber: Transcriber;
let microphone: Microphone | undefined;
let recording: { chunks: Float32Array[]; peak: number } | undefined;
let current = 0;
let runId = "";
let judgements: Judgement[] = [];
let takes: number[] = [];

startButton.addEventListener("click", () => {
  startButton.disabled = true;
  begin().catch((error: unknown) => {
    status.textContent = String(error);
    startButton.disabled = false;
  });
});

recordButton.addEventListener("click", () => void toggleSentence());
redoButton.addEventListener("click", () => void startSentence());
nextButton.addEventListener("click", () => {
  current++;
  if (current < SENTENCES.length) showSentence();
  else showResults();
});
talkButton.addEventListener("click", () => void toggleTalk());

async function begin(): Promise<void> {
  const assets = await loadAssetsWithProgress(status, byId<HTMLProgressElement>("progress"));
  transcriber = await Transcriber.create(assets);
  if (!(await ensureMicrophone())) {
    startButton.disabled = false;
    return;
  }
  setup.hidden = true;
  freeTalk.hidden = false;
  startTest();
}

async function ensureMicrophone(): Promise<boolean> {
  if (microphone) return true;
  try {
    microphone = await openMicrophone(receiveAudio);
    level.hidden = false;
    status.textContent = `Microphone: ${microphone.label}`;
    return true;
  } catch (error) {
    status.textContent = explainMicrophoneError(error);
    return false;
  }
}

function receiveAudio(pcm: Float32Array): void {
  const peak = pcm.reduce((highest, sample) => Math.max(highest, Math.abs(sample)), 0);
  level.value = peak;
  if (!recording) return;
  recording.peak = Math.max(recording.peak, peak);
  recording.chunks.push(pcm);
  transcriber.push(pcm);
}

function startTest(): void {
  current = 0;
  judgements = [];
  takes = SENTENCES.map(() => 0);
  runId = new Date().toISOString().slice(0, 19).replace(/[-:]/g, "").replace("T", "-");
  results.replaceChildren();
  voiceTest.hidden = false;
  showSentence();
}

function showSentence(): void {
  position.textContent = `Sentence ${current + 1} of ${SENTENCES.length}`;
  sentenceText.textContent = SENTENCES[current]!.text;
  heard.replaceChildren();
  recordButton.textContent = "Record";
  recordButton.hidden = false;
  redoButton.hidden = true;
  nextButton.hidden = true;
  recordButton.focus();
}

async function startSentence(): Promise<void> {
  recordButton.hidden = false;
  redoButton.hidden = true;
  nextButton.hidden = true;
  recordButton.textContent = "Done reading";
  talkButton.disabled = true;
  recordButton.focus();
  startRecording(heard);
}

let tracker = new StrikeTracker(TEST_WORDS);

function startRecording(container: HTMLElement): void {
  tracker = new StrikeTracker(TEST_WORDS);
  container.replaceChildren();
  recording = { chunks: [], peak: 0 };
  transcriber.start((transcript) => {
    tracker.update(transcript);
    showTranscript(container, transcript);
  });
}

async function stopRecording(): Promise<{ transcript: Transcript; chunks: Float32Array[]; peak: number }> {
  await new Promise((resolve) => setTimeout(resolve, TAIL_MS));
  const { chunks, peak } = recording!;
  recording = undefined;
  return { transcript: await transcriber.finish(), chunks, peak };
}

async function toggleSentence(): Promise<void> {
  if (!recording) {
    await startSentence();
    return;
  }
  recordButton.disabled = true;
  const { transcript, chunks, peak } = await stopRecording();
  recordButton.disabled = false;
  talkButton.disabled = false;
  redoButton.hidden = false;
  if (peak < SILENT_PEAK) {
    recordButton.hidden = true;
    heard.textContent = "No sound came through. Check the microphone, then record again.";
    redoButton.focus();
    return;
  }

  const sentence = SENTENCES[current]!;
  judgements[current] = judge(sentence, joinWords(transcript.committed), tracker.strikes);
  takes[current]!++;
  recordButton.hidden = true;
  nextButton.hidden = false;
  nextButton.textContent = current + 1 < SENTENCES.length ? "Next sentence" : "See my results";
  nextButton.focus();
  await save(`${sentence.id}.wav`, encodeWav(chunks));
}

async function save(name: string, body: BodyInit): Promise<void> {
  const response = await fetch(`/save-recording/${runId}/${name}`, { method: "POST", body }).catch(() => undefined);
  if (!response?.ok) status.textContent = "That recording could not be saved to this PC. The result still counts.";
}

function showResults(): void {
  voiceTest.hidden = true;
  const totals = total(judgements);
  const heading = document.createElement("h2");
  heading.textContent = `Your voice: ${totalsText(totals)}`;
  const verdict = document.createElement("p");
  verdict.textContent =
    totals.caught >= PASS_MARK
      ? `That passes. It needed ${PASS_MARK} of 10.`
      : `That is under ${PASS_MARK} of 10, so we look at other options before going on.`;
  const again = document.createElement("button");
  again.textContent = "Run the test again";
  again.addEventListener("click", startTest);
  results.replaceChildren(heading, verdict, resultsTable(judgements), again);
  void save("results.json", JSON.stringify({ totals, takes, judgements }, null, 2));
}

async function toggleTalk(): Promise<void> {
  if (!recording) {
    startRecording(talkTranscript);
    recordButton.disabled = true;
    redoButton.disabled = true;
    nextButton.disabled = true;
    talkButton.textContent = "Stop";
    return;
  }
  talkButton.disabled = true;
  await stopRecording();
  talkButton.disabled = false;
  recordButton.disabled = false;
  redoButton.disabled = false;
  nextButton.disabled = false;
  talkButton.textContent = "Start talking";
}
