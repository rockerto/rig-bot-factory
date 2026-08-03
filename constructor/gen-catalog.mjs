#!/usr/bin/env node
/**
 * Regenera catalog.json desde los module.manifest.json.
 * El manifest es la fuente de verdad; el catálogo es un índice derivado — nunca editarlo a mano.
 *
 * Uso: node constructor/gen-catalog.mjs [--check]
 *   --check  no escribe; sale con código 1 si catalog.json está desactualizado
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MODULES_DIR = path.join(ROOT, 'modules');
const OUT = path.join(ROOT, 'catalog.json');
const check = process.argv.includes('--check');

const entries = [];
for (const fn of fs.readdirSync(MODULES_DIR).sort()) {
  if (fn.startsWith('_')) continue;
  const fnDir = path.join(MODULES_DIR, fn);
  if (!fs.statSync(fnDir).isDirectory()) continue;
  for (const name of fs.readdirSync(fnDir).sort()) {
    const modDir = path.join(fnDir, name);
    const manifestPath = path.join(modDir, 'module.manifest.json');
    if (!fs.existsSync(manifestPath)) continue;
    let m;
    try {
      m = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    } catch (e) {
      console.error(`✖ manifest inválido: ${manifestPath}: ${e.message}`);
      process.exit(1);
    }
    const relPath = path.relative(ROOT, modDir);
    const expectedName = `${fn}/${name}`;
    if (m.name !== expectedName) {
      console.error(`✖ manifest.name "${m.name}" no coincide con su ruta "${expectedName}" (${manifestPath})`);
      process.exit(1);
    }
    entries.push({
      name: m.name,
      function: m.function,
      path: relPath,
      origin: m.origin,
      runtime: m.runtime,
      env: (m.env || []).map((e) => e.key),
      provides: m.provides || [],
      requires: m.requires || [],
      compatible_with: m.compatible_with || [],
      scenario_fit: m.scenario_fit || [],
      status: m.status,
    });
  }
}

const catalog = { version: '1.0.0', generated_by: 'constructor/gen-catalog.mjs', modules: entries };
const json = JSON.stringify(catalog, null, 2) + '\n';

if (check) {
  const current = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
  if (current !== json) {
    console.error('✖ catalog.json desactualizado — correr: node constructor/gen-catalog.mjs');
    process.exit(1);
  }
  console.log(`✔ catalog.json al día (${entries.length} módulos)`);
} else {
  fs.writeFileSync(OUT, json);
  console.log(`✔ catalog.json regenerado: ${entries.length} módulos`);
  for (const e of entries) console.log(`  - ${e.name} [${e.status}]`);
}
