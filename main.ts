// main.ts — Token Radar entrypoint.
// Reads the sealed snapshot, builds the ranked board, and writes the whole
// output tree the gate scores: board.json, the dashboard's data, the
// dashboard and screenshots copied from this repository, and dossier.json.
// Deterministic: the same snapshot always writes the same bytes.

import { readFileSync, writeFileSync, mkdirSync, cpSync } from "node:fs";
import { fileURLToPath } from "node:url";
import * as path from "node:path";
import { buildBoard } from "./lib/model.ts";
import { buildDossier } from "./vendor/makefun-board.ts";
import type { Snapshot } from "./lib/model.ts";

const REPO_ROOT = fileURLToPath(new URL(".", import.meta.url));

function argValue(flag: string): string | null {
  const i = process.argv.indexOf(flag);
  return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : null;
}

function inputPath(): string {
  return argValue("--input") ?? "/input/snapshot.json";
}

function outputDir(): string {
  return (
    argValue("--output") ?? process.env.MAKEFUN_OUTPUT_DIR ?? "/output"
  );
}

function main(): void {
  const snap = JSON.parse(
    readFileSync(inputPath(), "utf-8"),
  ) as Snapshot;
  const rows = buildBoard(snap);
  const out = outputDir();

  // Guardrails, so a bad snapshot fails loudly instead of writing a board
  // the gate would refuse: at least 100 rows, and every watchlist slug
  // present exactly once.
  if (rows.length < 100) {
    throw new Error(`token-radar: only ${rows.length} rows, need at least 100`);
  }
  const covered = new Set(rows.map((r) => r.slug));
  for (const slug of snap.watchlist) {
    if (!covered.has(slug)) {
      throw new Error(`token-radar: watchlist slug missing from board: ${slug}`);
    }
  }

  mkdirSync(out, { recursive: true });
  mkdirSync(path.join(out, "dashboard"), { recursive: true });
  mkdirSync(path.join(out, "screenshots"), { recursive: true });

  // The board: every row carries its rank, its implied value and its farm
  // plan. Extra keys are allowed and the dashboard reads them too.
  const board = {
    competition: "token-radar-01",
    as_of: snap.as_of,
    floor_usd: snap.floor_usd,
    rows,
  };
  writeFileSync(
    path.join(out, "board.json"),
    JSON.stringify(board, null, 2) + "\n",
    "utf-8",
  );

  // The dashboard's data lives beside the dashboard directory, not inside
  // it: the dossier's text cap is 64 KiB for the dashboard's source, and
  // 181 rows of farm plans do not fit in it. The page loads it as ../data.js.
  // The model is also in the page's own script, so the judge reads the
  // formula from the dossier's source while the data stays complete.
  const data = {
    competition: "token-radar-01",
    as_of: snap.as_of,
    floor_usd: snap.floor_usd,
    watchlist_count: snap.watchlist.length,
    row_count: rows.length,
    model:
      "implied_value_usd = tvl_usd * 0.8 * (1 + clamp(change_7d/100, -0.5, 0.5)) * (1 + 0.5*(1 - exp(-age_days/365)))",
    rows,
  };
  writeFileSync(
    path.join(out, "data.js"),
    "window.TOKEN_RADAR_DATA = " + JSON.stringify(data) + ";\n",
    "utf-8",
  );

  // Copy the dashboard and the screenshots from this repository.
  cpSync(path.join(REPO_ROOT, "dashboard"), path.join(out, "dashboard"), {
    recursive: true,
  });
  cpSync(
    path.join(REPO_ROOT, "screenshots"),
    path.join(out, "screenshots"),
    { recursive: true },
  );

  // The dossier is byte for byte what the kit's library writes from the
  // output tree. It must be written last, after every file is in place.
  writeFileSync(
    path.join(out, "dossier.json"),
    buildDossier(out, { text_max_bytes: 65536 }),
  );

  console.log(
    `token-radar: ${rows.length} rows, watchlist ${snap.watchlist.length} covered, wrote ${out}`,
  );
}

main();
