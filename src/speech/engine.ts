// Adapted from TinyASR's web demo (Apache-2.0): https://github.com/dkaraush/tinyasr/blob/main/web/index.html

import type { SpeechAssets } from "./assets";
import { instantiateThreaded, now } from "./threads";

export interface Word {
  text: string;
  start: number;
  end: number;
  join?: boolean;
}

export type SpeechEvent =
  | { type: "commit" | "replace"; words: Word[] }
  | { type: "partial"; open: Word[]; tail: Word[] }
  | { type: "eou"; at: number; p: number };

interface Exports {
  memory: WebAssembly.Memory;
  tinyasr_alloc(size: number): number;
  tinyasr_dealloc(pointer: number, size: number): void;
  tinyasr_clock(): number;
  tinyasr_load(asr: number, asrLength: number, vad: number, vadLength: number, error: number, errorLength: number): number;
  tinyasr_set_parallel_for(models: number, parallelFor: number, user: number, threads: number): void;
  tinyasr_web_parallel_for(): number;
  tinyasr_session_new(
    models: number,
    language: number,
    clock: number,
    beam: number,
    lowCpu: number,
    error: number,
    errorLength: number,
  ): number;
  tinyasr_session_push(session: number, pcm: number, length: number): number;
  tinyasr_session_finish(session: number): number;
  tinyasr_session_free(session: number): void;
}

const ERROR_LENGTH = 512;
const DEFAULT_BEAM = 0;

export class Engine {
  private session = 0;

  private constructor(
    private readonly wasm: Exports,
    private readonly models: number,
  ) {}

  static async load({ wasm: wasmBytes, model, vad, threads }: SpeechAssets): Promise<Engine> {
    const wasm = await instantiate(wasmBytes, threads);
    const asrCopy = copyIn(wasm, new Uint8Array(model));
    const vadCopy = copyIn(wasm, new Uint8Array(vad));
    const models = withError(wasm, (error) =>
      wasm.tinyasr_load(asrCopy, model.byteLength, vadCopy, vad.byteLength, error, ERROR_LENGTH),
    );
    wasm.tinyasr_dealloc(asrCopy, model.byteLength);
    wasm.tinyasr_dealloc(vadCopy, vad.byteLength);
    if (threads > 1) wasm.tinyasr_set_parallel_for(models, wasm.tinyasr_web_parallel_for(), 0, threads);
    return new Engine(wasm, models);
  }

  start(): void {
    this.end();
    const { wasm } = this;
    const language = new TextEncoder().encode("en\0");
    const pointer = copyIn(wasm, language);
    try {
      this.session = withError(wasm, (error) =>
        wasm.tinyasr_session_new(this.models, pointer, wasm.tinyasr_clock(), DEFAULT_BEAM, 0, error, ERROR_LENGTH),
      );
    } finally {
      wasm.tinyasr_dealloc(pointer, language.length);
    }
  }

  push(pcm: Float32Array): SpeechEvent[] {
    if (!this.session) return [];
    const { wasm } = this;
    const size = pcm.length * 4;
    const pointer = wasm.tinyasr_alloc(size);
    new Float32Array(wasm.memory.buffer, pointer, pcm.length).set(pcm);
    try {
      return parseEvents(wasm, wasm.tinyasr_session_push(this.session, pointer, pcm.length));
    } finally {
      wasm.tinyasr_dealloc(pointer, size);
    }
  }

  finish(): SpeechEvent[] {
    if (!this.session) return [];
    const events = parseEvents(this.wasm, this.wasm.tinyasr_session_finish(this.session));
    this.end();
    return events;
  }

  private end(): void {
    if (this.session) this.wasm.tinyasr_session_free(this.session);
    this.session = 0;
  }
}

async function instantiate(wasmBytes: ArrayBuffer, threads: number): Promise<Exports> {
  if (threads > 1) {
    const { exports, memory } = await instantiateThreaded(wasmBytes, threads);
    return { ...(exports as unknown as Exports), memory };
  }
  const { instance } = await WebAssembly.instantiate(wasmBytes, { env: { now } });
  return instance.exports as unknown as Exports;
}

function copyIn(wasm: Exports, bytes: Uint8Array): number {
  const pointer = wasm.tinyasr_alloc(bytes.length);
  new Uint8Array(wasm.memory.buffer).set(bytes, pointer);
  return pointer;
}

function readString(wasm: Exports, pointer: number): string {
  const memory = new Uint8Array(wasm.memory.buffer);
  return new TextDecoder().decode(memory.slice(pointer, memory.indexOf(0, pointer)));
}

function parseEvents(wasm: Exports, pointer: number): SpeechEvent[] {
  return pointer ? (JSON.parse(readString(wasm, pointer)) as SpeechEvent[]) : [];
}

function withError(wasm: Exports, create: (error: number) => number): number {
  const error = wasm.tinyasr_alloc(ERROR_LENGTH);
  new Uint8Array(wasm.memory.buffer)[error] = 0;
  const result = create(error);
  const message = readString(wasm, error);
  wasm.tinyasr_dealloc(error, ERROR_LENGTH);
  if (!result) throw new Error(message || "The speech engine could not start.");
  return result;
}
