import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { defineConfig, type Plugin } from "vite";

const MAX_RECORDING_BYTES = 10_000_000;

function contentSecurityPolicy(): Plugin {
  return {
    name: "content-security-policy",
    transformIndexHtml: (_html, context) => [
      {
        tag: "meta",
        attrs: {
          "http-equiv": "Content-Security-Policy",
          content: [
            "default-src 'self'",
            "script-src 'self' 'wasm-unsafe-eval'",
            `style-src 'self'${context.server ? " 'unsafe-inline'" : ""}`,
            "connect-src 'self' https://api.github.com https://huggingface.co https://*.hf.co",
            "object-src 'none'",
            "base-uri 'none'",
            "form-action 'none'",
          ].join("; "),
        },
        injectTo: "head-prepend",
      },
    ],
  };
}

function saveRecordingsLocally(): Plugin {
  return {
    name: "save-recordings-locally",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/save-recording", (request, response) => {
        const end = (status: number) => {
          response.statusCode = status;
          response.end();
        };
        const match = /^\/(\d{8}-\d{6})\/([bc]\d{2}\.wav|results\.json)$/.exec(request.url ?? "");
        if (request.method !== "POST" || !match || request.headers.origin !== `http://${request.headers.host}`) {
          end(400);
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        request.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size <= MAX_RECORDING_BYTES) chunks.push(chunk);
        });
        request.on("end", () => {
          if (size > MAX_RECORDING_BYTES) {
            end(413);
            return;
          }
          const folder = join(server.config.root, "recordings", match[1]!);
          mkdir(folder, { recursive: true })
            .then(() => writeFile(join(folder, match[2]!), Buffer.concat(chunks)))
            .then(
              () => end(204),
              () => end(500),
            );
        });
      });
    },
  };
}

export default defineConfig({
  plugins: [contentSecurityPolicy(), saveRecordingsLocally()],
  server: {
    port: 5173,
    strictPort: true,
    headers: {
      "Cross-Origin-Opener-Policy": "same-origin",
      "Cross-Origin-Embedder-Policy": "require-corp",
    },
    watch: { ignored: ["**/recordings/**", "**/test/clips/**"] },
  },
});
