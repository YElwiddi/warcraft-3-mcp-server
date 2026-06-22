/**
 * war3map.wtg — the GUI trigger tree (categories / variables / triggers) shown in the
 * World Editor's Trigger Editor. war3map.wct holds the custom-text (raw JASS) bodies.
 *
 * IMPORTANT: whatever the GUI tree contains, the World Editor *compiles* it down to
 * war3map.j (or .lua) — which is the script the game actually runs and which this server
 * reads/writes directly (wc3_read_script / wc3_write_script / wc3_add_trigger). So this
 * module is for *inspecting* the editor-side trigger tree; durable logic changes go through
 * the script. mdx-m3-viewer parses the modern (0x80000004) WTG; the matching WCT format is
 * not yet parseable, so custom-text is reported best-effort.
 */
import { createRequire } from 'node:module';
import { readStrings, resolveTrigStr } from './strings.js';
import type { War3Map } from './map.js';

const require = createRequire(import.meta.url);
const War3MapWtg = require('mdx-m3-viewer/dist/cjs/parsers/w3x/wtg/file.js').default as {
  new (): {
    load(b: Uint8Array): void;
    version: number;
    categories: { id: number; name: string; isComment: number }[];
    variables: { name: string; type: string; isArray?: number; initialValue?: string }[];
    triggers: {
      name: string;
      description: string;
      isComment: number;
      isEnabled: number;
      isCustom: number;
      isInitiallyOff: number;
      runOnInitialization: number;
      category: number;
      ecas?: unknown[];
    }[];
  };
};
const War3MapWct = require('mdx-m3-viewer/dist/cjs/parsers/w3x/wct/file.js').default as {
  new (): { load(b: Uint8Array): void; version: number; triggers: { text: string }[] };
};

export function readTriggers(map: War3Map): object {
  const wtgFile = map.get('war3map.wtg');
  if (!wtgFile) {
    return {
      hasGuiTriggers: false,
      note: 'No war3map.wtg — this map has no GUI trigger tree. Its logic (if any) lives entirely in the map script (wc3_read_script).',
    };
  }

  const strings = (() => { try { return readStrings(map); } catch { return {}; } })();
  const resolve = (s: string) => resolveTrigStr(strings, s ?? '');

  const wtg = new War3MapWtg();
  wtg.load(wtgFile.bytes());

  const triggers = wtg.triggers.map((t) => ({
    name: resolve(t.name),
    description: resolve(t.description),
    category: t.category,
    isComment: !!t.isComment,
    isEnabled: !!t.isEnabled,
    isCustomText: !!t.isCustom,
    initiallyOff: !!t.isInitiallyOff,
    runOnInit: !!t.runOnInitialization,
    actionCount: Array.isArray(t.ecas) ? t.ecas.length : 0,
  }));

  // Custom-text bodies (war3map.wct): best-effort — the modern format isn't parseable yet.
  let customText: object;
  const wctFile = map.get('war3map.wct');
  if (!wctFile) {
    customText = { available: false, reason: 'no war3map.wct' };
  } else {
    try {
      const wct = new War3MapWct();
      wct.load(wctFile.bytes());
      customText = { available: true, blocks: wct.triggers.map((x) => x.text) };
    } catch (e) {
      customText = {
        available: false,
        reason: `WCT parse not supported for this format version (${e instanceof Error ? e.message : e}). The compiled bodies are in the map script — use wc3_read_script.`,
        bytes: wctFile.bytes().length,
      };
    }
  }

  return {
    hasGuiTriggers: true,
    formatVersion: wtg.version >>> 0, // unsigned (modern tree = 0x80000004)
    categories: wtg.categories.map((c) => ({ id: c.id, name: resolve(c.name), isComment: !!c.isComment })),
    variables: wtg.variables.map((v) => ({
      name: v.name, type: v.type, isArray: !!v.isArray, initialValue: v.initialValue,
    })),
    triggerCount: triggers.length,
    triggers,
    customText,
    note: 'GUI triggers compile to the map script. To change runtime behavior reliably, edit the script (wc3_add_trigger / wc3_write_script).',
  };
}
