import { Resampler } from "./resampler";

export interface Microphone {
  label: string;
  close(): void;
}

export async function openMicrophone(onAudio: (pcm: Float32Array) => void): Promise<Microphone> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  });
  const context = new AudioContext();
  const close = () => {
    stream.getTracks().forEach((track) => track.stop());
    void context.close();
  };
  try {
    await context.audioWorklet.addModule(`${import.meta.env.BASE_URL}mic-worklet.js`);
    const source = context.createMediaStreamSource(stream);
    const node = new AudioWorkletNode(context, "mic");
    const resampler = new Resampler(context.sampleRate);
    node.port.onmessage = (message: MessageEvent<Float32Array>) => onAudio(resampler.push(message.data));
    source.connect(node);
    await context.resume();
  } catch (error) {
    close();
    throw error;
  }
  return { label: stream.getAudioTracks()[0]?.label || "Default microphone", close };
}

export function explainMicrophoneError(error: unknown): string {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError") {
    return "The microphone is blocked. Allow it from the icon next to the address bar, then try again.";
  }
  if (name === "NotFoundError") return "No microphone found. Plug one in, then try again.";
  if (name === "NotReadableError") return "Another app is using the microphone. Close it, then try again.";
  return `The microphone could not start: ${String(error)}`;
}
