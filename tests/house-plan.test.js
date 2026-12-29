// A house is made from its seed, and saved games and other players keep only the seed and the choices: what a seed gives must not change
// unnoticed. These are fingerprints of the plans. If one differs on purpose, run the test with --print and put the new ones here.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { choices, cottagePlan } from '../js/render/buildings/plan.js';

const auto = Object.fromEntries(Object.keys(choices).filter((id) => choices[id].includes('auto')).map((id) => [id, 'auto']));
const cases = { 'by default': {}, 'all left to the seed': auto, 'small and new': { size: 0, wear: 0, ivy: 0 }, 'large and worn': { ...auto, size: 1, wear: 1, ivy: 1 } };
const fingerprint = (options) => {
  const hash = createHash('sha256');
  for (let seed = 1; seed <= 100; seed++) hash.update(JSON.stringify(cottagePlan({ ...options, seed })));
  return hash.digest('hex').slice(0, 16);
};
const found = Object.fromEntries(Object.entries(cases).map(([name, options]) => [name, fingerprint(options)]));
if (process.argv.includes('--print')) console.log(found);

assert.deepEqual(found, {
  'by default': 'ecba6cf72cb32445',
  'all left to the seed': 'cdc2bd4173539af1',
  'small and new': 'b57585efdc56d4d4',
  'large and worn': 'd928ae5a9831b292',
}, 'the plans of houses have changed');

console.log(`House plan checks passed (${Object.keys(cases).length} sets of 100 seeds)`);
