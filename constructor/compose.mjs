#!/usr/bin/env node
/**
 * compose("bot con RAG + botones + ingesta PDF") → spec ad-hoc → assemble → bot
 * Composición POR FEATURES (no por escenario preset). La única decisión LLM es
 * semántica: qué módulos del catálogo calzan con las features pedidas. El cierre
 * de dependencias (requires ⊆ provides), la elección de base y el ensamblado son
 * código determinista (Regla 5).
 *
 * Uso:
 *   node constructor/compose.mjs "<requerimiento>" [--out <dir>] [--slots '<json>']
 *   node constructor/compose.mjs --modules "a/b,c/d" [--out <dir>] [--slots '<json>']  # sin LLM
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
function arg(flag) {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : undefined;
}
const modulesFlag = arg('--modules');
const request = !args[0] || args[0].startsWith('--') ? null : args[0];
if (!request && !modulesFlag) {
  console.error('uso: compose.mjs "<requerimiento>" | --modules "a/b,c/d" [--out <dir>] [--slots <json>]');
  process.exit(1);
}
const extraSlots = arg('--slots') ? JSON.parse(arg('--slots')) : {};

const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, 'catalog.json'), 'utf8'));
const byName = Object.fromEntries(catalog.modules.map((m) => [m.name, m]));
const nonBase = catalog.modules.filter((m) => m.function !== 'base');

// ---- 1. selección de módulos: --modules determinista, o Haiku semántico ----
let picked = [];
let slots = {};
if (modulesFlag) {
  picked = modulesFlag.split(',').map((s) => s.trim()).filter(Boolean);
  for (const name of picked) {
    if (!byName[name]) {
      console.error(`✖ módulo no está en el catálogo: ${name}`);
      process.exit(1);
    }
  }
  console.log(`→ módulos por flag (sin LLM): ${picked.join(', ')}`);
} else {
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  const client = new Anthropic();
  const schema = {
    type: 'object',
    properties: {
      modules: {
        type: 'array',
        items: { type: 'string', enum: nonBase.map((m) => m.name) },
        minItems: 1,
      },
      bot_id: { type: 'string' },
      brand_name: { type: 'string' },
      reasoning: { type: 'string' },
      features_sin_cobertura: {
        type: 'array',
        items: { type: 'string' },
        description: 'features pedidas que NINGÚN módulo del catálogo cubre',
      },
    },
    required: ['modules', 'bot_id', 'brand_name', 'reasoning', 'features_sin_cobertura'],
    additionalProperties: false,
  };
  const response = await client.messages.create({
    model: 'claude-haiku-4-5',
    max_tokens: 1024,
    system: [
      'Eres el selector de módulos de la fábrica de chatbots RIG. El usuario pide un bot POR FEATURES.',
      'Tu ÚNICA tarea: elegir del catálogo los módulos que cubren las features pedidas. NO elijas módulos base (eso lo decide código). NO agregues dependencias de plomería (config/auth/session) salvo que el usuario las pida como feature — el resolver las agrega solo.',
      'Si una feature pedida no tiene módulo en el catálogo, decláralo en features_sin_cobertura — NO elijas un módulo que no calza para tapar el hueco.',
      'bot_id: slug kebab-case. brand_name: del requerimiento o derivado del rubro.',
      '',
      'CATÁLOGO (nombre · función · para qué escenarios · estado):',
      ...nonBase.map((m) => `- ${m.name} · ${m.function} · ${(m.scenario_fit || []).join('; ') || 's/d'} · ${m.status}`),
    ].join('\n'),
    messages: [{ role: 'user', content: `Requerimiento: ${request}` }],
    output_config: { format: { type: 'json_schema', schema } },
  });
  const parsed = JSON.parse(response.content.find((b) => b.type === 'text')?.text);
  picked = parsed.modules;
  slots = { bot_id: parsed.bot_id, brand_name: parsed.brand_name };
  console.log(`→ Haiku eligió módulos: ${picked.join(', ')}`);
  console.log(`  razón: ${parsed.reasoning}`);
  if (parsed.features_sin_cobertura.length) {
    console.warn(`⚠ features SIN cobertura en el catálogo: ${parsed.features_sin_cobertura.join(' · ')}`);
    console.warn('  El bot se ensambla sin ellas. Extraer/crear esos módulos para cubrirlas.');
  }
}

// ---- 2. cierre de dependencias (determinista) ----
const set = new Set(picked.filter((n) => byName[n].function !== 'base'));
let guard = 0;
while (guard++ < 50) {
  const provides = new Set([...set].flatMap((n) => byName[n].provides || []));
  provides.add('http.api'); // lo aporta la base, que se elige después
  const unmet = [...set]
    .flatMap((n) => (byName[n].requires || []).map((r) => ({ mod: n, req: r })))
    .filter(({ req }) => !provides.has(req));
  if (unmet.length === 0) break;
  const { mod, req } = unmet[0];
  const candidates = nonBase.filter((m) => (m.provides || []).includes(req) && !set.has(m.name));
  if (candidates.length === 0) {
    console.error(`✖ ${mod} requiere "${req}" y ningún módulo del catálogo lo provee`);
    process.exit(1);
  }
  // preferencia determinista: verificado > extraido-sin-probar > stub; luego alfabético
  const rank = { verificado: 0, 'extraido-sin-probar': 1, stub: 2 };
  candidates.sort((a, b) => (rank[a.status] - rank[b.status]) || a.name.localeCompare(b.name));
  set.add(candidates[0].name);
  console.log(`→ resolver: + ${candidates[0].name} (provee "${req}" que requiere ${mod})`);
}

// ---- 3. elección de base (determinista, por runtime) ----
const runtimes = new Set([...set].map((n) => byName[n].runtime));
let baseName;
if (runtimes.has('python')) {
  console.error('✖ hay módulos runtime python y no existe base/python-fastapi en el catálogo aún');
  process.exit(1);
} else if (runtimes.has('nextjs')) {
  baseName = 'base/next-app-router';
} else {
  baseName = 'base/node-serverless';
}
if (!byName[baseName]) {
  console.error(`✖ base requerida no está en el catálogo: ${baseName}`);
  process.exit(1);
}
console.log(`→ base elegida por runtime (${[...runtimes].join(',')}): ${baseName}`);

// ---- 4. spec ad-hoc + slots requeridos ----
slots = { ...slots, ...extraSlots };
const botId = (slots.bot_id || 'custom-bot').toLowerCase().replace(/[^a-z0-9-]/g, '-');
slots.bot_id = botId;
slots.brand_name = slots.brand_name || botId;

const allModules = [baseName, ...[...set].sort()];
const requiredKeys = new Set();
for (const name of allModules) {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, byName[name].path, 'module.manifest.json'), 'utf8'));
  for (const [key, def] of Object.entries(manifest.slots || {})) {
    if (key !== 'descripcion' && def && def.required) requiredKeys.add(key);
  }
}
const missing = [...requiredKeys].filter((k) => slots[k] === undefined);
if (missing.length) {
  console.error(`✖ slots requeridos sin valor: ${missing.join(', ')} — pásalos con --slots '{"clave":"valor"}'`);
  process.exit(1);
}

const spec = {
  scenario: `custom-${botId}`,
  description: `Composición por features${request ? `: ${request}` : ''}`,
  slots,
  modules: allModules,
};
const outDir = arg('--out') || path.join(ROOT, 'examples', botId);
const specPath = outDir + '.spec.json';
fs.mkdirSync(path.dirname(specPath), { recursive: true });
fs.writeFileSync(specPath, JSON.stringify(spec, null, 2) + '\n');
console.log(`→ spec ad-hoc: ${specPath}`);

// ---- 5. ensamblado determinista ----
execFileSync('node', [
  path.join(ROOT, 'constructor', 'assemble.mjs'),
  '--scenario', specPath,
  '--out', outDir,
], { stdio: 'inherit' });
