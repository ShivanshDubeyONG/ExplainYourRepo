import { helpForever, now, type HelperSetup, type ThreadedExports } from "./threads";

addEventListener("message", async ({ data }: MessageEvent<HelperSetup>) => {
  const instance = await WebAssembly.instantiate(data.module, {
    env: {
      memory: data.memory,
      now,
      parallel_for: () => {
        throw new Error("Nested parallel step");
      },
    },
  });
  const wasm = instance.exports as unknown as ThreadedExports;
  wasm.__stack_pointer.value = data.stackTop;
  wasm.__wasm_init_tls(data.tls);
  postMessage("ready");
  helpForever(data.control, wasm.tinyasr_web_task);
});
