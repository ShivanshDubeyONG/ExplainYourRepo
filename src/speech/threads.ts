// Adapted from TinyASR's web demo (Apache-2.0): https://github.com/dkaraush/tinyasr/blob/main/web/index.html

export interface ThreadedExports {
  memory?: WebAssembly.Memory;
  __stack_pointer: WebAssembly.Global;
  __tls_size: WebAssembly.Global;
  __wasm_init_tls(pointer: number): void;
  tinyasr_alloc(size: number): number;
  tinyasr_web_parallel_for(): number;
  tinyasr_web_task(task: number, context: number, index: number): void;
}

export interface HelperSetup {
  module: WebAssembly.Module;
  memory: WebAssembly.Memory;
  control: Int32Array;
  stackTop: number;
  tls: number;
}

const INITIAL_PAGES = 1024;
const MAXIMUM_PAGES = 16384;
const STACK_BYTES = 1 << 20;
const SPINS_BEFORE_SLEEP = 2000;
const STARTUP_TIMEOUT_MS = 10000;

const STEP = 0;
const COUNT = 1;
const NEXT = 2;
const DONE = 3;
const TASK = 4;
const CONTEXT = 5;

export const now = () => performance.now() / 1000;

export async function instantiateThreaded(
  wasmBytes: ArrayBuffer,
  threads: number,
): Promise<{ exports: WebAssembly.Exports; memory: WebAssembly.Memory }> {
  const memory = new WebAssembly.Memory({ initial: INITIAL_PAGES, maximum: MAXIMUM_PAGES, shared: true });
  const control = new Int32Array(new SharedArrayBuffer(64));
  const helperCount = threads - 1;
  const module = await WebAssembly.compile(wasmBytes);
  let runTask: ThreadedExports["tinyasr_web_task"];

  const parallelFor = (count: number, task: number, context: number) => {
    control[COUNT] = count;
    control[TASK] = task;
    control[CONTEXT] = context;
    Atomics.store(control, NEXT, 0);
    Atomics.store(control, DONE, 0);
    Atomics.add(control, STEP, 1);
    Atomics.notify(control, STEP);
    runShare(control, runTask);
    let spins = 0;
    for (let done = Atomics.load(control, DONE); done < helperCount; done = Atomics.load(control, DONE)) {
      if (spins++ > SPINS_BEFORE_SLEEP) Atomics.wait(control, DONE, done, 1);
    }
  };

  const instance = await WebAssembly.instantiate(module, { env: { memory, now, parallel_for: parallelFor } });
  const wasm = instance.exports as unknown as ThreadedExports;
  runTask = wasm.tinyasr_web_task;
  await Promise.all(
    Array.from({ length: helperCount }, () =>
      startHelper({
        module,
        memory,
        control,
        stackTop: wasm.tinyasr_alloc(STACK_BYTES) + STACK_BYTES,
        tls: wasm.tinyasr_alloc(wasm.__tls_size.value as number),
      }),
    ),
  );
  return { exports: instance.exports, memory };
}

function startHelper(setup: HelperSetup): Promise<void> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./helper.ts", import.meta.url), { type: "module" });
    const timeout = setTimeout(() => reject(new Error("A speech engine thread did not start.")), STARTUP_TIMEOUT_MS);
    worker.onmessage = () => {
      clearTimeout(timeout);
      resolve();
    };
    worker.onerror = (event) => reject(new Error(`A speech engine thread failed: ${event.message}`));
    worker.postMessage(setup);
  });
}

export function helpForever(control: Int32Array, runTask: ThreadedExports["tinyasr_web_task"]): never {
  let seen = 0;
  for (;;) {
    for (let spins = 0; Atomics.load(control, STEP) === seen; spins++) {
      if (spins > SPINS_BEFORE_SLEEP) Atomics.wait(control, STEP, seen);
    }
    seen = Atomics.load(control, STEP);
    runShare(control, runTask);
    Atomics.add(control, DONE, 1);
    Atomics.notify(control, DONE);
  }
}

function runShare(control: Int32Array, runTask: ThreadedExports["tinyasr_web_task"]): void {
  const count = control[COUNT]!;
  const task = control[TASK]!;
  const context = control[CONTEXT]!;
  for (let i = Atomics.add(control, NEXT, 1); i < count; i = Atomics.add(control, NEXT, 1)) runTask(task, context, i);
}
