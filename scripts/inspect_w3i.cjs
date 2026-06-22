#!/usr/bin/env node
// Diagnose why mdx's w3i parser crashes on a given map.
const fs = require('node:fs');
const War3Map = require('mdx-m3-viewer/dist/cjs/parsers/w3x/map.js').default;

const map = new War3Map();
map.load(new Uint8Array(fs.readFileSync(process.argv[2])), true);
const f = map.get('war3map.w3i');
const b = Buffer.from(f.bytes());

console.log('w3i byteLength:', b.length);
console.log('version (int32 @0):', b.readInt32LE(0));
console.log('saves/loadingScreen ints @4,@8:', b.readInt32LE(4), b.readInt32LE(8));
try {
  const info = map.getMapInformation();
  console.log('mdx parsed OK; buildVersion =', info.getBuildVersion());
} catch (e) {
  console.log('mdx parse FAILED:', e.message);
}
console.log('first 96 bytes hex:');
console.log(b.subarray(0, 96).toString('hex').replace(/(..)/g, '$1 ').trimEnd());
