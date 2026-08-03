#!/usr/bin/env node
/**
 * assemble(spec) → bot
 * Ensamblador determinista: mismo spec ⇒ mismo bot. Sin LLM.
 *
 * Uso:
 *   node constructor/assemble.mjs --scenario scenarios/<x>.json --out <dir> [--slots '<json>']
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function fail(msg) {
  console.error(`✖ ${msg}`);
  process.exit(1);
}

function readJson(p) {
  if (!fs.existsSync(p)) fail(`no existe: ${p}`);
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch (e) {
    fail(`JSON inválido en ${p}: ${e.message}`);
  }
}

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue;
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

// ---- args ----
const args = process.argv.slice(2);
function arg(flag) {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : undefined;
}
const scenarioPath = arg('--scenario');
const outDir = arg('--out');
const extraSlots = arg('--slots') ? JSON.parse(arg('--slots')) : {};
if (!scenarioPath || !outDir) fail('uso: assemble.mjs --scenario <spec.json> --out <dir> [--slots <json>]');

// ---- 1. cargar spec + catálogo ----
const spec = readJson(path.resolve(scenarioPath));
const catalog = readJson(path.join(ROOT, 'catalog.json'));
const byName = Object.fromEntries(catalog.modules.map((m) => [m.name, m]));

const moduleRefs = (spec.modules || []).map((m) => (typeof m === 'string' ? { name: m, config: {} } : m));
if (moduleRefs.length === 0) fail('el spec no declara módulos');

// ---- 2. resolver manifests ----
const resolved = moduleRefs.map((ref) => {
  const cat = byName[ref.name];
  if (!cat) fail(`módulo no está en catalog.json: ${ref.name}`);
  const dir = path.join(ROOT, cat.path);
  const manifest = readJson(path.join(dir, 'module.manifest.json'));
  return { ref, cat, dir, manifest };
});

const bases = resolved.filter((r) => r.manifest.function === 'base');
if (bases.length !== 1) fail(`el spec debe incluir exactamente 1 módulo base (tiene ${bases.length})`);
const base = bases[0];

// ---- 3. validar compatibilidad: requires ⊆ provides ----
const provides = new Set(resolved.flatMap((r) => r.manifest.provides || []));
const missing = [];
for (const r of resolved) {
  for (const req of r.manifest.requires || []) {
    if (!provides.has(req)) missing.push(`${r.ref.name} requiere "${req}" y ningún módulo del spec lo provee`);
  }
}
if (missing.length) fail(`incompatibilidades:\n  - ${missing.join('\n  - ')}`);

// ---- 4. validar slots requeridos ----
const slots = { ...(spec.slots || {}), ...extraSlots };
const missingSlots = [];
for (const r of resolved) {
  for (const [key, def] of Object.entries(r.manifest.slots || {})) {
    if (key === 'descripcion') continue;
    if (def && def.required && slots[key] === undefined) missingSlots.push(`${key} (${r.ref.name})`);
  }
}
if (missingSlots.length) fail(`slots requeridos sin valor: ${missingSlots.join(', ')}`);

// ---- 5. copiar base + montar módulos ----
const out = path.resolve(outDir);
if (fs.existsSync(out) && fs.readdirSync(out).length > 0) fail(`el destino no está vacío: ${out}`);
copyDir(path.join(base.dir, 'src'), out);

for (const r of resolved) {
  if (r === base) continue;
  const mount = r.manifest.mount || path.join('modules', r.manifest.name);
  copyDir(path.join(r.dir, 'src'), path.join(out, mount));
}

// ---- 5.5. wiring estático generado (solo base nextjs) ----
// El bundler de Next no puede empaquetar imports dinámicos de rutas descubiertas
// en runtime; como el set de módulos es conocido al ensamblar, se genera un
// wiring con imports estáticos. Determinista: mismo spec ⇒ mismo wiring.
if (base.manifest.runtime === 'nextjs') {
  // tokens inyectables como deps del engine: token → nombre del export del provider
  const INJECTABLE = { 'rag.retrieve': 'retrieve' };
  const imports = ['// AUTOGENERADO por constructor/assemble.mjs — no editar a mano.'];
  const body = [''];

  const engine = resolved.find((r) => r.manifest.function === 'conversation-engine');
  if (engine) {
    imports.push(`import * as engineMod from '../${engine.manifest.mount}/index';`);
    const deps = [];
    let i = 0;
    for (const req of engine.manifest.requires || []) {
      const exportName = INJECTABLE[req];
      if (!exportName) continue;
      const provider = resolved.find((r) => r !== engine && (r.manifest.provides || []).includes(req));
      if (!provider) continue;
      const alias = `dep${i++}`;
      imports.push(`import * as ${alias} from '../${provider.manifest.mount}/index';`);
      deps.push(`${exportName}: (${alias} as { ${exportName}?: unknown }).${exportName}`);
    }
    body.push('export const engine = {');
    body.push('  reply: (p: { messages: Array<{ role: string; content: string }>; config: Record<string, unknown> }) =>');
    body.push(`    (engineMod as unknown as { reply: (x: unknown) => Promise<string> }).reply({ ...p, deps: { ${deps.join(', ')} } }),`);
    body.push('};');
  } else {
    body.push('export const engine: { reply: (p: unknown) => Promise<string> } | null = null;');
  }

  // widget: si hay varios, gana el de token provides más específico (más largo)
  const widgets = resolved
    .filter((r) => r.manifest.function === 'widget')
    .sort((a, b) => Math.max(...(b.manifest.provides || ['']).map((t) => t.length)) - Math.max(...(a.manifest.provides || ['']).map((t) => t.length)));
  if (widgets.length) {
    imports.push(`import * as widgetMod from '../${widgets[0].manifest.mount}/index.js';`);
    body.push('export const renderWidgetJs: ((p: { query: Record<string, string>; baseUrl: string }) => string) | null =');
    body.push(`  (widgetMod as { renderWidgetJs?: (p: { query: Record<string, string>; baseUrl: string }) => string }).renderWidgetJs ?? null;`);
    if (widgets.length > 1) console.warn(`⚠ ${widgets.length} widgets montados — /api/widget sirve ${widgets[0].ref.name}`);
  } else {
    body.push('export const renderWidgetJs: ((p: { query: Record<string, string>; baseUrl: string }) => string) | null = null;');
  }

  fs.mkdirSync(path.join(out, 'lib'), { recursive: true });
  fs.writeFileSync(path.join(out, 'lib', 'wiring.generated.ts'), imports.concat(body).join('\n') + '\n');
}

// ---- 6. merge de dependencias en package.json ----
const pkgPath = path.join(out, 'package.json');
const pkg = fs.existsSync(pkgPath) ? readJson(pkgPath) : { name: 'bot', version: '0.1.0', dependencies: {} };
pkg.name = (slots.bot_id || spec.scenario || 'rig-bot').toLowerCase().replace(/[^a-z0-9-]/g, '-');
pkg.dependencies = pkg.dependencies || {};
for (const r of resolved) {
  for (const dep of r.manifest.deps || []) {
    const [name, ver] = dep.includes('@', 1) ? [dep.slice(0, dep.lastIndexOf('@')), dep.slice(dep.lastIndexOf('@') + 1)] : [dep, 'latest'];
    if (pkg.dependencies[name] && pkg.dependencies[name] !== ver && pkg.dependencies[name] !== 'latest') {
      console.warn(`⚠ conflicto de versión ${name}: base=${pkg.dependencies[name]} vs ${r.ref.name}=${ver} — gana la base`);
    } else {
      pkg.dependencies[name] = pkg.dependencies[name] || ver;
    }
  }
}
pkg.dependencies = Object.fromEntries(Object.entries(pkg.dependencies).sort(([a], [b]) => a.localeCompare(b)));
fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');

// ---- 7. config del bot + .env.schema ----
fs.writeFileSync(path.join(out, 'bot.config.json'), JSON.stringify({
  scenario: spec.scenario,
  assembled_from: resolved.map((r) => r.ref.name).sort(),
  slots,
  module_config: Object.fromEntries(moduleRefs.filter((m) => Object.keys(m.config || {}).length).map((m) => [m.name, m.config])),
}, null, 2) + '\n');

const envLines = ['# Variables requeridas por los módulos ensamblados. Completar en .env.local — NUNCA commitear valores.'];
const seen = new Set();
for (const r of resolved) {
  for (const e of r.manifest.env || []) {
    if (seen.has(e.key)) continue;
    seen.add(e.key);
    envLines.push(`# ${e.description || ''} [módulo: ${r.ref.name}]${e.required ? ' (REQUERIDA)' : ''}`);
    envLines.push(`${e.key}=`);
  }
}
fs.writeFileSync(path.join(out, '.env.schema'), envLines.join('\n') + '\n');

// ---- 8. reporte ----
const report = [
  `# Bot ensamblado · ${pkg.name}`,
  '',
  `- Escenario: ${spec.scenario}`,
  `- Base: ${base.ref.name}`,
  `- Módulos: ${resolved.filter((r) => r !== base).map((r) => r.ref.name).join(', ') || '(solo base)'}`,
  '',
  '## Próximos pasos',
  '1. `cp .env.schema .env.local` y completar las variables',
  '2. `npm install`',
  '3. `npm run dev`',
  '',
  '## Gotchas heredados',
  ...resolved.flatMap((r) => (r.manifest.gotchas || []).map((g) => `- [${r.ref.name}] ${g}`)),
].join('\n');
fs.writeFileSync(path.join(out, 'BUILD_REPORT.md'), report + '\n');

console.log(`✔ bot ensamblado en ${out}`);
console.log(`  base: ${base.ref.name}`);
console.log(`  módulos: ${resolved.length - 1}`);
console.log(`  env requerido: ${[...seen].join(', ') || 'ninguno'}`);
