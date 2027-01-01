import type { SpeechAssets } from "./assets";
import { Engine, type SpeechEvent } from "./engine";

export type Request =
  | ({ type: "load" } & SpeechAssets)
  | { type: "start" }
  | { type: "audio"; pcm: Float32Array }
  | { type: "finish" };

export type Response =
  | { type: "loaded" }
  | { type: "events"; events: SpeechEvent[]; heardSeconds: number }
  | { type: "finished"; events: SpeechEvent[]; heardSeconds: number }
  | { type: "error"; message: string };

const SAMPLE_RATE = 16000;
let engine: Engine | undefined;
let heardSamples = 0;

function reply(response: Response): void {
  postMessage(response);
}

async function handle(request: Request): Promise<void> {
  if (request.type === "load") {
    engine = await Engine.load(request);
    reply({ type: "loaded" });
    return;
  }
  if (!engine) throw new Error("The speech engine is not loaded.");
  if (request.type === "start") {
    heardSamples = 0;
    engine.start();
  } else if (request.type === "audio") {
    heardSamples += request.pcm.length;
    reply({ type: "events", events: engine.push(request.pcm), heardSeconds: heardSamples / SAMPLE_RATE });
  } else {
    reply({ type: "finished", events: engine.finish(), heardSeconds: heardSamples / SAMPLE_RATE });
  }
}

addEventListener("message", (message: MessageEvent<Request>) => {
  handle(message.data).catch((error: unknown) => reply({ type: "error", message: String(error) }));
});
