#!/usr/bin/env node
/**
 * Replace one internal file in a WC3 map and repack — without tripping the
 * w3i-parser crash that breaks mdx-m3-viewer's War3Map.save() on some maps.
 *
 * War3Map.save() always calls getMapInformation() (to decide whether to prepend
 * the 512-byte HM3W header). On this map the w3i parser throws
 * "Invalid typed array length", taking every server write tool down with it.
 *
 * We instead repack at the archive level (map.archive.save(), no w3i parse) and
 * preserve whatever header the *original* file had verbatim — strictly more
 * faithful than save()'s buildVersion-based guess.
 *
 * Usage: node scripts/repack_file.cjs <mapPath> <internalName> <srcPath> <outPath>
 */
const fs = require('node:fs');

const War3Map = require('mdx-m3-viewer/dist/cjs/parsers/w3x/map.js').default;
const War3MapUnitsDoo = require('mdx-m3-viewer/dist/cjs/parsers/w3x/unitsdoo/file.js').default;

const [, , mapPath, internalName, srcPath, outPath] = process.argv;
if (!mapPath || !internalName || !srcPath || !outPath) {
  console.error('usage: node repack_file.cjs <mapPath> <internalName> <srcPath> <outPath>');
  process.exit(2);
}

const raw = fs.readFileSync(mapPath);
const map = new War3Map();
map.load(new Uint8Array(raw), false); // writable; load() does NOT parse w3i

const data = fs.readFileSync(srcPath);
const ab = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
if (!map.set(internalName, ab)) {
  throw new Error(`archive.set failed for ${internalName}`);
}

const archiveBuffer = map.archive.save();
if (!archiveBuffer) throw new Error('archive.save() returned null');

// Preserve the original HM3W header (512-byte block) if the source had one.
const hasHeader = raw.length >= 4 && raw.toString('binary', 0, 4) === 'HM3W';
const outBytes = hasHeader
  ? Buffer.concat([Buffer.from(raw.subarray(0, 512)), Buffer.from(archiveBuffer)])
  : Buffer.from(archiveBuffer);
fs.writeFileSync(outPath, outBytes);

// --- verify: reopen the output (readonly) and list its placed units ---
const out = new War3Map();
out.load(new Uint8Array(fs.readFileSync(outPath)), true);
const dooFile = out.get('war3mapUnits.doo');
let units = null;
if (dooFile) {
  const bytes = Buffer.from(dooFile.bytes());
  let bv = 1;
  for (const cand of [1, 200]) {
    try {
      const p = new War3MapUnitsDoo();
      p.load(bytes, cand);
      if (Buffer.from(p.save(cand)).equals(bytes)) { bv = cand; break; }
    } catch { /* try next */ }
  }
  const doo = new War3MapUnitsDoo();
  doo.load(bytes, bv);
  units = doo.units.map((u) => ({ id: u.id, player: u.player, location: Array.from(u.location) }));
}

console.log(JSON.stringify({
  hasHeader,
  internalName,
  archiveBytes: archiveBuffer.byteLength,
  outBytes: outBytes.length,
  outPath,
  fileCount: out.getFileNames().length,
  units,
}, null, 2));
