import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { viteWorker } from "./vite-worker.ts";
import type { ReleaseProfile } from "./release-profile.ts";

const OUTPUT = ".cloudflare/output/v1";

export function workerOutput(root: string) {
  const directory = join(root, OUTPUT, "workers/default");
  return {
    directory,
    bundle: join(directory, "bundle"),
    assets: join(directory, "assets"),
    entry: join(directory, "bundle/index.js"),
  };
}

export async function verifyWorkerOutput(
  root: string,
  profile: ReleaseProfile,
) {
  const output = workerOutput(root);
  const config = JSON.parse(
    await readFile(join(root, OUTPUT, "config.json"), "utf8"),
  );
  const generated = JSON.parse(
    await readFile(join(output.directory, "worker.config.json"), "utf8"),
  );
  const { entrypoint, ...worker } = viteWorker("production", profile).worker;
  if (
    entrypoint !== "worker/index.ts" ||
    !isDeepStrictEqual(config.settings, { accountId: profile.accountId }) ||
    !isDeepStrictEqual(config.buildContext, {
      mode: "release",
      isPreview: false,
    }) ||
    !isDeepStrictEqual(generated, {
      ...worker,
      manifest: { type: "partial", mainModule: "index.js", modules: {} },
    })
  )
    throw new Error(
      "Worker build differs from the reviewed release configuration",
    );
  if (
    !isDeepStrictEqual(await readdir(output.bundle), ["index.js"]) ||
    (await readFile(output.entry, "utf8")).includes("sourceMappingURL=")
  )
    throw new Error("Expected a single Worker module without source maps");
  return output;
}
