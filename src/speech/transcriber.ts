import type { SpeechAssets } from "./assets";
import type { SpeechEvent, Word } from "./engine";
import type { Request, Response } from "./worker";

export interface Transcript {
  committed: Word[];
  pending: Word[];
  heardSeconds: number;
}

export class Transcriber {
  private transcript: Transcript = emptyTranscript();
  private onUpdate: (transcript: Transcript) => void = () => {};
  private settle?: { resolve: () => void; reject: (error: Error) => void };

  private constructor(private readonly worker: Worker) {
    worker.addEventListener("message", (message: MessageEvent<Response>) => this.receive(message.data));
    worker.addEventListener("error", (event) => this.settle?.reject(new Error(event.message)));
  }

  static async create(assets: SpeechAssets): Promise<Transcriber> {
    const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    const transcriber = new Transcriber(worker);
    await transcriber.request({ type: "load", ...assets });
    return transcriber;
  }

  start(onUpdate: (transcript: Transcript) => void): void {
    this.transcript = emptyTranscript();
    this.onUpdate = onUpdate;
    this.send({ type: "start" });
  }

  push(pcm: Float32Array): void {
    this.send({ type: "audio", pcm });
  }

  async finish(): Promise<Transcript> {
    await this.request({ type: "finish" });
    return this.transcript;
  }

  close(): void {
    this.worker.terminate();
  }

  private send(request: Request): void {
    this.worker.postMessage(request);
  }

  private request(request: Request): Promise<void> {
    return new Promise((resolve, reject) => {
      this.settle = { resolve, reject };
      this.send(request);
    });
  }

  private receive(response: Response): void {
    if (response.type === "error") {
      this.settle?.reject(new Error(response.message));
      return;
    }
    if (response.type !== "loaded") {
      this.transcript = applyEvents(this.transcript, response.events, response.heardSeconds);
      this.onUpdate(this.transcript);
    }
    if (response.type !== "events") this.settle?.resolve();
  }
}

export function emptyTranscript(): Transcript {
  return { committed: [], pending: [], heardSeconds: 0 };
}

export function applyEvents(transcript: Transcript, events: SpeechEvent[], heardSeconds: number): Transcript {
  let { committed, pending } = transcript;
  for (const event of events) {
    if (event.type === "commit") {
      committed = [...committed, ...event.words];
      pending = [];
    } else if (event.type === "replace") {
      committed = event.words;
      pending = [];
    } else if (event.type === "partial") {
      pending = [...event.open, ...event.tail];
    }
  }
  return { committed, pending, heardSeconds };
}
