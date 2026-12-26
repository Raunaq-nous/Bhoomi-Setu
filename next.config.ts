import { copyFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER, PHASE_PRODUCTION_BUILD } from "next/constants";

const nextConfig: NextConfig = { reactStrictMode: true };

/** The map draws boundaries in a worker that the bundler cannot find, so its files are served from public/. */
function copyMapWorker() {
  const from = join(process.cwd(), "node_modules/maplibre-gl/dist");
  const to = join(process.cwd(), "public/maplibre");
  mkdirSync(to, { recursive: true });
  for (const file of ["maplibre-gl-worker.mjs", "maplibre-gl-shared.mjs"]) copyFileSync(join(from, file), join(to, file));
}

export default function config(phase: string): NextConfig {
  if (phase === PHASE_PRODUCTION_BUILD || phase === PHASE_DEVELOPMENT_SERVER) copyMapWorker();
  return nextConfig;
}
