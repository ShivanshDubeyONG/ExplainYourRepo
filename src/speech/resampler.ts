const ZERO_CROSSINGS = 16;
const PASSBAND = 0.92;

export class Resampler {
  private readonly halfWidth: number;
  private readonly kernels: Float32Array[];
  private readonly divisor: number;
  private buffer: Float32Array;
  private bufferStart: number;
  private produced = 0;

  constructor(
    private readonly inputRate: number,
    private readonly outputRate = 16000,
  ) {
    const cutoff = Math.min(1, outputRate / inputRate) * PASSBAND;
    this.halfWidth = Math.ceil(ZERO_CROSSINGS / cutoff);
    this.divisor = gcd(inputRate, outputRate);
    const phases = outputRate / this.divisor;
    this.kernels = Array.from({ length: phases }, (_, phase) => makeKernel(phase / phases, cutoff, this.halfWidth));
    this.buffer = new Float32Array(this.halfWidth);
    this.bufferStart = -this.halfWidth;
  }

  push(input: Float32Array): Float32Array {
    const samples = new Float32Array(this.buffer.length + input.length);
    samples.set(this.buffer);
    samples.set(input, this.buffer.length);

    const output: number[] = [];
    let center = this.nextCenter();
    while (center + this.halfWidth < this.bufferStart + samples.length) {
      const phase = ((this.produced * this.inputRate) % this.outputRate) / this.divisor;
      const kernel = this.kernels[phase]!;
      const first = center - this.halfWidth - this.bufferStart;
      let sum = 0;
      for (let i = 0; i < kernel.length; i++) sum += samples[first + i]! * kernel[i]!;
      output.push(sum);
      this.produced++;
      center = this.nextCenter();
    }

    const keepFrom = Math.min(samples.length, center - this.halfWidth - this.bufferStart);
    this.buffer = samples.slice(keepFrom);
    this.bufferStart += keepFrom;
    return Float32Array.from(output);
  }

  private nextCenter(): number {
    return Math.floor((this.produced * this.inputRate) / this.outputRate);
  }
}

function makeKernel(offset: number, cutoff: number, halfWidth: number): Float32Array {
  const kernel = Float32Array.from({ length: halfWidth * 2 + 1 }, (_, i) => {
    const distance = i - halfWidth - offset;
    if (Math.abs(distance) >= halfWidth) return 0;
    const angle = Math.PI * distance * cutoff;
    const sinc = angle === 0 ? 1 : Math.sin(angle) / angle;
    return sinc * (0.5 + 0.5 * Math.cos((Math.PI * distance) / halfWidth));
  });
  const total = kernel.reduce((sum, value) => sum + value, 0);
  return kernel.map((value) => value / total);
}

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}
