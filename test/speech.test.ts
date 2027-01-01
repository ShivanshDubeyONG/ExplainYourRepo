import { expect, test } from "vitest";
import { judge, total } from "../src/speech-test/judge";
import { encodeWav } from "../src/speech-test/wav";
import { Resampler } from "../src/speech/resampler";
import { applyEvents, emptyTranscript } from "../src/speech/transcriber";

const word = (text: string) => ({ text, start: 0, end: 1 });

function tone(frequency: number, rate: number): Float32Array {
  return Float32Array.from({ length: rate }, (_, i) => Math.sin((2 * Math.PI * frequency * i) / rate));
}

function resample(input: Float32Array, rate: number, chunk: number): Float32Array {
  const resampler = new Resampler(rate);
  const output: number[] = [];
  for (let i = 0; i < input.length; i += chunk) output.push(...resampler.push(input.subarray(i, i + chunk)));
  return Float32Array.from(output);
}

test.each([48000, 44100, 16000, 8000])("resampling from %i Hz keeps a speech tone intact", (rate) => {
  const output = resample(tone(1000, rate), rate, 1920);
  const expected = tone(1000, 16000);
  expect(output.length).toBeGreaterThan(15900);
  for (let i = 100; i < output.length; i++) expect(Math.abs(output[i]! - expected[i]!)).toBeLessThan(0.02);
});

test("resampling removes sound the engine cannot represent", () => {
  const output = resample(tone(12000, 48000), 48000, 1920).subarray(100);
  expect(Math.max(...output.map(Math.abs))).toBeLessThan(0.02);
});

test("chunk size does not change the resampled audio", () => {
  const input = tone(700, 44100);
  expect(resample(input, 44100, 128)).toEqual(resample(input, 44100, 5000));
});

test("committed words replace pending ones", () => {
  const partial = applyEvents(emptyTranscript(), [{ type: "partial", open: [word("a")], tail: [word("b")] }], 1);
  expect(partial).toMatchObject({ committed: [], pending: [word("a"), word("b")] });
  const final = applyEvents(partial, [{ type: "commit", words: [word("A"), word("B.")] }], 2);
  expect(final).toEqual({ committed: [word("A"), word("B.")], pending: [], heardSeconds: 2 });
});

test("the test counts caught, missed and false strikes", () => {
  const strike = (banned: string) => ({ banned, spokenAt: 1, struckAt: 2 });
  const judgements = [
    judge({ id: "1", text: "", banned: "robust" }, "", [strike("robust")]),
    judge({ id: "2", text: "", banned: "robust" }, "", [strike("scalable")]),
    judge({ id: "3", text: "", banned: "robust" }, "", [strike("robust"), strike("robust")]),
    judge({ id: "4", text: "" }, "", [strike("robust")]),
    judge({ id: "5", text: "" }, "", []),
  ];
  expect(total(judgements)).toEqual({ caught: 2, missed: 1, falseStrikes: 3 });
});

test("recordings are valid WAV files", async () => {
  const bytes = new DataView(await encodeWav([Float32Array.of(0, 1), Float32Array.of(-2)]).arrayBuffer());
  expect(bytes.byteLength).toBe(50);
  expect(bytes.getUint32(40, true)).toBe(6);
  expect([44, 46, 48].map((offset) => bytes.getInt16(offset, true))).toEqual([0, 32767, -32767]);
});
