const fs = require('node:fs');
const War3Map = require('mdx-m3-viewer/dist/cjs/parsers/w3x/map.js').default;
const m = new War3Map();
m.load(new Uint8Array(fs.readFileSync(process.argv[2])), true);
for (const f of ['war3map.wtg', 'war3map.wct', 'war3map.w3r']) {
  const file = m.get(f);
  if (!file) { console.log(f, 'MISSING'); continue; }
  const b = Buffer.from(file.bytes());
  console.log(f, 'len', b.length, 'first16', b.subarray(0, 16).toString('hex'));
}
