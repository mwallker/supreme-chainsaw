// Shaders live in js/render/shaders and nowhere else, as modules that also load without a browser.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const render = new URL('../js/render/', import.meta.url), names = new Map(), GLSL = /^\s*(uniform|varying|attribute|precision|void|float|vec[234]|mat[234]|sampler2D)\s+\w+/;
for (const file of readdirSync(render, { recursive: true }).map((f) => f.replaceAll('\\', '/')).filter((f) => f.endsWith('.js'))) {
  if (!file.startsWith('shaders/')) {
    readFileSync(new URL(file, render), 'utf8').split('\n').forEach((line, i) => assert.ok(!GLSL.test(line), `${file}:${i + 1} has shader code; it belongs in js/render/shaders`));
    continue;
  }
  assert.ok(file.endsWith('.glsl.js'), `${file}: a shader file ends in .glsl.js`);
  for (const [name, value] of Object.entries(await import(new URL(file, render)))) {
    assert.ok(['string', 'function'].includes(typeof value), `${file}: ${name} is no shader code`);
    // Three.js tells programs apart by the text of onBeforeCompile, so two shaders of one name could be taken for the same.
    assert.ok(!names.has(name), `${file} and ${names.get(name)} both have a "${name}"`);
    names.set(name, file);
  }
}
assert.ok(names.size > 100);
console.log(`Shader checks passed (${names.size} pieces)`);
