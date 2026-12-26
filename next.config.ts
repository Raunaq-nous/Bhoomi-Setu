import { copyFileSync, cpSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER, PHASE_PRODUCTION_BUILD } from "next/constants";

const nextConfig: NextConfig = { reactStrictMode: true };

/** The map and the PDF reader each run a worker that the bundler cannot find, so their files are served from public/. */
function copyWorkers() {
  const from = join(process.cwd(), "node_modules/maplibre-gl/dist");
  const to = join(process.cwd(), "public/maplibre");
  mkdirSync(to, { recursive: true });
  for (const file of ["maplibre-gl-worker.mjs", "maplibre-gl-shared.mjs"]) copyFileSync(join(from, file), join(to, file));
  const reader = join(process.cwd(), "node_modules/pdfjs-dist");
  const readerTo = join(process.cwd(), "public/pdfjs");
  mkdirSync(readerTo, { recursive: true });
  copyFileSync(join(reader, "legacy/build/pdf.worker.min.mjs"), join(readerTo, "pdf.worker.min.mjs"));
  for (const folder of ["wasm", "cmaps", "standard_fonts"]) cpSync(join(reader, folder), join(readerTo, folder), { recursive: true });
}

export default function config(phase: string): NextConfig {
  if (phase === PHASE_PRODUCTION_BUILD || phase === PHASE_DEVELOPMENT_SERVER) copyWorkers();
  return nextConfig;
}
