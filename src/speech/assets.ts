const MODEL_BASE =
  "https://huggingface.co/TelegramMessenger/TinyASR/resolve/688bb321efd4609a4ff1378647faba0a6ce4e48e/models/";
const CACHE_NAME = "speech-model-688bb321";

const MODEL = {
  url: `${MODEL_BASE}en-ru-uk.tzf.gz`,
  bytes: 33400935,
  sha256: "5215d4e6c90b9c119f1267862d83833ba5b6ea9c28c5df4ebefe4265e26f2f53",
};
const MAX_THREADS = 4;
const VAD = {
  url: `${MODEL_BASE}silero_vad.onnx.gz`,
  bytes: 1936861,
  sha256: "4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13",
};

export interface SpeechAssets {
  wasm: ArrayBuffer;
  model: ArrayBuffer;
  vad: ArrayBuffer;
  threads: number;
}

export interface Progress {
  loadedBytes: number;
  totalBytes: number;
  fromCache: boolean;
}

export async function loadSpeechAssets(
  onProgress: (progress: Progress) => void,
  maxThreads = MAX_THREADS,
): Promise<SpeechAssets> {
  const loaded = { model: 0, vad: 0 };
  let downloading = false;
  const report = (key: "model" | "vad") => (bytes: number, fromCache: boolean) => {
    loaded[key] = bytes;
    downloading ||= !fromCache;
    onProgress({
      loadedBytes: loaded.model + loaded.vad,
      totalBytes: MODEL.bytes + VAD.bytes,
      fromCache: !downloading,
    });
  };
  const threads = crossOriginIsolated ? Math.min(maxThreads, navigator.hardwareConcurrency) : 1;
  const [wasm, model, vad] = await Promise.all([
    fetchWasm(threads > 1 ? "tinyasr-mt" : "tinyasr"),
    fetchModelFile(MODEL, report("model")),
    fetchModelFile(VAD, report("vad")),
  ]);
  return { wasm, model, vad, threads };
}

async function fetchWasm(build: string): Promise<ArrayBuffer> {
  const relaxed = await fetchBytes(`tinyasr/${build}-relaxed.wasm`);
  return WebAssembly.validate(relaxed) ? relaxed : fetchBytes(`tinyasr/${build}.wasm`);
}

async function fetchBytes(path: string): Promise<ArrayBuffer> {
  const response = await fetch(import.meta.env.BASE_URL + path);
  if (!response.ok) throw new Error(`Could not load the speech engine (${response.status}).`);
  return response.arrayBuffer();
}

async function fetchModelFile(
  file: typeof MODEL,
  onProgress: (bytes: number, fromCache: boolean) => void,
): Promise<ArrayBuffer> {
  const cache = await caches.open(CACHE_NAME).catch(() => undefined);
  const cached = await cache?.match(file.url);
  if (cached) {
    const bytes = await cached.arrayBuffer();
    if (await matches(bytes, file.sha256)) {
      onProgress(bytes.byteLength, true);
      return gunzip(bytes);
    }
    await cache?.delete(file.url);
  }
  const bytes = await download(file.url, (count) => onProgress(count, false));
  if (!(await matches(bytes, file.sha256))) {
    throw new Error("The speech model download was damaged. Please try again.");
  }
  await cache?.put(file.url, new Response(bytes)).catch(() => undefined);
  return gunzip(bytes);
}

async function download(url: string, onProgress: (bytes: number) => void): Promise<ArrayBuffer> {
  const response = await fetch(url, { referrerPolicy: "no-referrer", credentials: "omit" });
  if (!response.ok || !response.body) {
    throw new Error(`Could not download the speech model (${response.status}). Please try again.`);
  }
  const reader = response.body.getReader();
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let count = 0;
  for (let read = await reader.read(); !read.done; read = await reader.read()) {
    parts.push(read.value);
    count += read.value.length;
    onProgress(count);
  }
  return new Blob(parts).arrayBuffer();
}

async function matches(bytes: ArrayBuffer, sha256: string): Promise<boolean> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("") === sha256;
}

function gunzip(bytes: ArrayBuffer): Promise<ArrayBuffer> {
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
}
