#!/usr/bin/env node
/**
 * request("necesito un bot de X") → spec → assemble → bot
 * La única superficie LLM de la fábrica: Haiku mapea el requerimiento al menú
 * de escenarios del catálogo y llena slots. No escribe código, no decide wiring.
 *
 * Uso:
 *   node constructor/request.mjs "necesito un bot de reservas para clínica dental" [--out <dir>]
 * Requiere ANTHROPIC_API_KEY (o perfil `ant auth login`).
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const request = process.argv[2];
if (!request || request.startsWith('--')) {
  console.error('uso: request.mjs "<requerimiento en lenguaje natural>" [--out <dir>]');
  process.exit(1);
}
const outIdx = process.argv.indexOf('--out');
const outDir = outIdx >= 0 ? process.argv[outIdx + 1] : path.join(ROOT, 'examples', 'bot-' + Date.now());

// ---- menú de escenarios desde el catálogo ----
const scenarioFiles = fs.readdirSync(path.join(ROOT, 'scenarios')).filter((f) => f.endsWith('.json')).sort();
const scenarios = scenarioFiles.map((f) => {
  const s = JSON.parse(fs.readFileSync(path.join(ROOT, 'scenarios', f), 'utf8'));
  return { file: f, id: s.scenario, description: s.description, slots: Object.keys(s.slots || {}) };
});
if (scenarios.length === 0) {
  console.error('✖ no hay escenarios en scenarios/');
  process.exit(1);
}

// ---- capa 0 determinista: match exacto por id, sin LLM ----
const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
let chosen = scenarios.find((s) => norm(request).includes(norm(s.id)));
let slots = {};

// ---- slots requeridos del escenario (determinista, desde los manifests) ----
function requiredSlotKeys(scenarioFile) {
  const spec = JSON.parse(fs.readFileSync(path.join(ROOT, 'scenarios', scenarioFile), 'utf8'));
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, 'catalog.json'), 'utf8'));
  const byName = Object.fromEntries(catalog.modules.map((m) => [m.name, m]));
  const keys = new Set();
  for (const ref of spec.modules || []) {
    const name = typeof ref === 'string' ? ref : ref.name;
    const cat = byName[name];
    if (!cat) continue;
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, cat.path, 'module.manifest.json'), 'utf8'));
    for (const [key, def] of Object.entries(manifest.slots || {})) {
      if (key !== 'descripcion' && def && def.required) keys.add(key);
    }
  }
  return { keys: [...keys], defaults: spec.slots || {} };
}

let _client;
async function client() {
  if (!_client) {
    const { default: Anthropic } = await import('@anthropic-ai/sdk');
    _client = new Anthropic();
  }
  return _client;
}

if (!chosen) {
  // ---- fase 1 Haiku: SOLO elegir escenario del menú ----
  const schema = {
    type: 'object',
    properties: {
      scenario: { type: 'string', enum: scenarios.map((s) => s.id) },
      brand_name_detectado: { type: 'string', description: 'nombre comercial si el requerimiento lo trae, si no cadena vacía' },
      reasoning: { type: 'string' },
    },
    required: ['scenario', 'brand_name_detectado', 'reasoning'],
    additionalProperties: false,
  };
  const response = await (await client()).messages.create({
    model: 'claude-haiku-4-5',
    max_tokens: 512,
    system: [
      'Eres el selector de la fábrica de chatbots RIG. Tu ÚNICA tarea: elegir del menú el escenario que mejor calza con el requerimiento.',
      'No inventes escenarios fuera del menú. Si nada calza bien, elige el más cercano y dilo en reasoning.',
      '',
      'MENÚ DE ESCENARIOS:',
      ...scenarios.map((s) => `- ${s.id}: ${s.description}`),
    ].join('\n'),
    messages: [{ role: 'user', content: `Requerimiento: ${request}` }],
    output_config: { format: { type: 'json_schema', schema } },
  });
  const parsed = JSON.parse(response.content.find((b) => b.type === 'text')?.text);
  chosen = scenarios.find((s) => s.id === parsed.scenario);
  if (parsed.brand_name_detectado) slots.brand_name = parsed.brand_name_detectado;
  console.log(`→ Haiku eligió: ${parsed.scenario}`);
  console.log(`  razón: ${parsed.reasoning}`);
} else {
  console.log(`→ match determinista: ${chosen.id} (sin LLM)`);
}

// ---- fase 2: slot-filling dinámico SOLO de los requeridos que falten ----
const { keys: reqKeys, defaults } = requiredSlotKeys(chosen.file);
const missing = reqKeys.filter((k) => slots[k] === undefined && defaults[k] === undefined);
if (missing.length) {
  const slotSchema = {
    type: 'object',
    properties: Object.fromEntries(missing.map((k) => [k, { type: 'string' }])),
    required: missing,
    additionalProperties: false,
  };
  const response = await (await client()).messages.create({
    model: 'claude-haiku-4-5',
    max_tokens: 1024,
    system: [
      `Escenario elegido: ${chosen.id}. Llena SOLO estos slots a partir del requerimiento: ${missing.join(', ')}.`,
      'bot_id: slug corto kebab-case derivado del requerimiento. brand_name: nombre comercial si el requerimiento lo trae, si no derívalo del rubro.',
      'Valores en español de Chile, neutros y profesionales.',
    ].join('\n'),
    messages: [{ role: 'user', content: `Requerimiento: ${request}` }],
    output_config: { format: { type: 'json_schema', schema: slotSchema } },
  });
  Object.assign(slots, JSON.parse(response.content.find((b) => b.type === 'text')?.text));
  console.log(`→ slots llenados por Haiku: ${missing.join(', ')}`);
}

// ---- ensamblado determinista ----
execFileSync('node', [
  path.join(ROOT, 'constructor', 'assemble.mjs'),
  '--scenario', path.join(ROOT, 'scenarios', chosen.file),
  '--out', outDir,
  '--slots', JSON.stringify(slots),
], { stdio: 'inherit' });
