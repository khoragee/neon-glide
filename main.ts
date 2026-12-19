// Neon Glide hand-in (Node 22, standard library only).
// Copies the playable game (game/) and its screenshots (screenshots/) to the output directory and writes
// dossier.json with the kit's vendored library, so the gate and the judge read exactly what ships.
// Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The bounty's gate caps: 4 screenshots of at most 256 KiB, game/ within 993 entries and 48 MiB.
const GATE_CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000,
};

function copyEntry(): void {
  mkdirSync(outputDir, { recursive: true });
  cpSync(join(repoRoot, 'game'), join(outputDir, 'game'), { recursive: true });
  mkdirSync(join(outputDir, 'screenshots'), { recursive: true });
  for (const name of readdirSync(join(repoRoot, 'screenshots')).sort()) {
    const from = join(repoRoot, 'screenshots', name);
    if (name.startsWith('.') || !statSync(from).isFile()) continue;
    cpSync(from, join(outputDir, 'screenshots', name));
  }
}

function writeDossier(): void {
  try {
    writeFileSync(join(outputDir, 'dossier.json'), buildDossier(outputDir, GATE_CAPS));
  } catch (err) {
    if (!(err instanceof DossierError)) throw err;
    console.error(`main.ts: dossier.json not written: ${err.message}`);
    process.exitCode = 1;
  }
}

copyEntry();
writeDossier();
