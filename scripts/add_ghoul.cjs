#!/usr/bin/env node
/**
 * Build a new war3mapUnits.doo that is the map's existing placements + one ghoul
 * dropped at the geometric centre of the terrain.
 *
 * Usage: node scripts/add_ghoul.cjs <mapPath> <outDooPath>
 *
 * We reuse the *same* mdx-m3-viewer parsers the wc3-mcp server itself uses for
 * wc3_read_placements, so the encoding matches what the server understands.
 * This script only produces the bytes; the actual archive write/repack is done
 * by the server's wc3_replace_file tool.
 */
const fs = require('node:fs');

const War3Map = require('mdx-m3-viewer/dist/cjs/parsers/w3x/map.js').default;
const War3MapW3e = require('mdx-m3-viewer/dist/cjs/parsers/w3x/w3e/file.js').default;
const War3MapUnitsDoo = require('mdx-m3-viewer/dist/cjs/parsers/w3x/unitsdoo/file.js').default;
const Unit = require('mdx-m3-viewer/dist/cjs/parsers/w3x/unitsdoo/unit.js').default;

const GHOUL_ID = 'ugho'; // Undead "Ghoul" raw code

const [, , mapPath, outDooPath] = process.argv;
if (!mapPath || !outDooPath) {
  console.error('usage: node add_ghoul.cjs <mapPath> <outDooPath>');
  process.exit(2);
}

const map = new War3Map();
map.load(new Uint8Array(fs.readFileSync(mapPath)), true);

// --- map centre, from the terrain file (w3i parser chokes on this RoC map) ---
const w3eFile = map.get('war3map.w3e');
if (!w3eFile) throw new Error('war3map.w3e not found');
const w3e = new War3MapW3e();
w3e.load(w3eFile.bytes());
const [cols, rows] = w3e.mapSize;
const centerX = w3e.centerOffset[0] + (cols - 1) * 64; // tilepoints are 128 apart
const centerY = w3e.centerOffset[1] + (rows - 1) * 64;

// --- existing placements ---
const unitsFile = map.get('war3mapUnits.doo');
if (!unitsFile) throw new Error('war3mapUnits.doo not found');
const original = Buffer.from(unitsFile.bytes());

// Pick the buildVersion whose round-trip reproduces the file byte-for-byte.
// buildVersion > 131 == Reforged (adds a per-unit 4-byte skin id); a classic
// .w3m has none, so the correct value must reproduce the original exactly.
let buildVersion = null;
for (const bv of [1, 200]) {
  try {
    const probe = new War3MapUnitsDoo();
    probe.load(original, bv);
    if (Buffer.from(probe.save(bv)).equals(original)) {
      buildVersion = bv;
      break;
    }
  } catch {
    /* wrong format for this bv -> try the next */
  }
}
if (buildVersion === null) {
  throw new Error('could not round-trip war3mapUnits.doo with either build version — aborting to avoid corruption');
}

const doo = new War3MapUnitsDoo();
doo.load(original, buildVersion);

const existing = doo.units.map((u) => ({ id: u.id, player: u.player, creationNumber: u.creationNumber }));
const maxCreation = doo.units.reduce((m, u) => Math.max(m, u.creationNumber), 0);

// --- the ghoul ---
const ghoul = new Unit();
ghoul.id = GHOUL_ID;
ghoul.variation = 0;
ghoul.location = new Float32Array([centerX, centerY, 0]);
ghoul.angle = 4.712389; // 270 deg, the World Editor's default facing
ghoul.scale = new Float32Array([1, 1, 1]);
ghoul.player = 0; // Player 1 (Red) — easy to re-own in the editor
ghoul.hitpoints = -1; // -1 == use default max HP
ghoul.mana = -1;
ghoul.creationNumber = maxCreation + 1;

doo.units.push(ghoul);
const out = doo.save(buildVersion);
fs.writeFileSync(outDooPath, Buffer.from(out));

// --- verify the bytes we just wrote re-parse and contain our ghoul ---
const check = new War3MapUnitsDoo();
check.load(new Uint8Array(fs.readFileSync(outDooPath)), buildVersion);
const last = check.units[check.units.length - 1];

console.log(JSON.stringify({
  mapPath,
  terrain: { cols, rows, centerOffset: Array.from(w3e.centerOffset) },
  center: { x: centerX, y: centerY },
  buildVersion,
  originalUnits: existing,
  originalByteLength: original.length,
  newByteLength: out.length,
  addedGhoul: { id: last.id, player: last.player, location: Array.from(last.location), angle: last.angle, creationNumber: last.creationNumber },
  reparsedUnitCount: check.units.length,
  outDooPath,
}, null, 2));
