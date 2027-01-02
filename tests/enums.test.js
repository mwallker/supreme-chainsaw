// A misspelt member of an enum, such as REGION.CLOHT, is undefined and says nothing. The types catch it in js/data and js/gameplay; this catches it
// everywhere. That the enum itself exists and is imported is up to the linter.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const js = new URL('../js/', import.meta.url), enums = new Map(); // the address of a module -> { name: enum }
const isEnum = (v) => !!v && typeof v === 'object' && Object.isFrozen(v) && Object.keys(v).length > 0
  && Object.entries(v).every(([member, value]) => /^[A-Z][A-Z0-9_]*$/.test(member) && typeof value === 'string');
for (const file of ['enums.js', 'items.js', 'enemies.js', 'objects.js', 'casts.js', 'classes.js', 'tiles.js'].map((f) => `data/${f}`).concat('gameplay/enums.js', 'render/enums.js', 'ui/enums.js', 'platform/enums.js')) {
  const url = new URL(file, js).href;
  enums.set(url, Object.fromEntries(Object.entries(await import(url)).filter(([, value]) => isEnum(value))));
  assert.ok(Object.keys(enums.get(url)).length, `${file} has no enum`);
}

let used = 0;
const wrong = [];
for (const file of readdirSync(js, { recursive: true }).map((f) => f.replaceAll('\\', '/')).filter((f) => f.endsWith('.js'))) {
  const url = new URL(file, js), source = readFileSync(url, 'utf8'), known = new Map();
  for (const [, names, from] of source.matchAll(/^import \{([^}]*)\} from '(\.[^']*)';/gm)) {
    const list = enums.get(new URL(from, url).href);
    if (list) for (const name of names.split(',')) { const [own, as = own] = name.trim().split(/ as /); if (list[own]) known.set(as, list[own]); }
  }
  // An enum is also used in the file that has it.
  for (const [name, list] of Object.entries(enums.get(url.href) || {})) known.set(name, list);
  for (const [name, list] of known) for (const [, member] of source.matchAll(new RegExp(`(?<![\\w.$'])${name}\\.(\\w+)`, 'g'))) {
    used++;
    if (!Object.hasOwn(list, member)) wrong.push(`${file}: ${name}.${member}`);
  }
}
assert.deepEqual(wrong, [], 'members that do not exist');
assert.ok(used > 3000, `only ${used} uses found: the pattern no longer fits the code`);

console.log(`Enum checks passed (${used} uses)`);
