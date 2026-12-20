import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { cloudflare } from "@cloudflare/vite-plugin";
import { fileURLToPath, URL } from "node:url";
import { resolve } from "node:path";
import { readReleaseProfile } from "./scripts/release-profile.ts";
import { viteWorker } from "./scripts/vite-worker.ts";

export default defineConfig(async ({ command, mode }) => {
  const release = mode === "release";
  const e2eState = mode === "e2e" ? process.env.HQ_E2E_STATE : undefined;
  if (release && command !== "build")
    throw new Error("Use the packaged Worker for isolated release previews");
  const reviewed = release
    ? await readReleaseProfile(process.env.HQ_RELEASE_PROFILE ?? "")
    : null;
  if (reviewed && reviewed.fingerprint !== process.env.HQ_RELEASE_REVIEW)
    throw new Error(
      "Review the exact deployment profile before building a release artifact",
    );
  return {
    build: { sourcemap: false },
    cacheDir:
      mode === "e2e"
        ? e2eState
          ? resolve(e2eState, "vite-cache")
          : "node_modules/.vite-e2e"
        : command === "serve"
          ? "node_modules/.vite-development"
          : "node_modules/.vite-production",
    plugins: [
      react(),
      tailwindcss(),
      cloudflare({
        remoteBindings: false,
        types: { generate: false },
        persistState: { path: e2eState || ".wrangler/state" },
        config: () =>
          viteWorker(
            command === "build"
              ? "production"
              : mode === "e2e"
                ? "e2e"
                : "development",
            reviewed?.profile,
          ),
      }),
    ],
    resolve: {
      alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
    },
    server: { host: "127.0.0.1", port: 5178, strictPort: true },
  };
});
