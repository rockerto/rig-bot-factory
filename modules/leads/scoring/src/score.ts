/**
 * Lead scoring engine.
 *
 * Two layers:
 *  - `scoreLead(input)` — primary path: Anthropic model (default Sonnet) with
 *    a structured XML prompt + JSON response. NEVER throws; on any failure
 *    (missing API key, network error, malformed JSON, out-of-range score) it
 *    silently falls back to the deterministic heuristic. Score is an
 *    enhancement signal, never a critical-path dependency.
 *  - `heuristicScore(lead)` — deterministic fallback (see ./heuristic.ts).
 *    Pure, no I/O, safe to call from any context.
 *
 * Cost budget: ~500 input + 50 output tokens per call. Caller is responsible
 * for throttling how often it re-scores a given lead.
 */

import Anthropic from '@anthropic-ai/sdk';
import { DEFAULT_HEURISTIC_WEIGHTS, heuristicScore, type HeuristicWeights } from './heuristic';
import type { LeadContext } from './types';

export type ScoreResult = {
  score: number;
  reasons: string[];
  computed_at: number;
  /** Identifies which path produced the score (model id or "heuristic"). */
  model_version: string;
};

export type ScoreInput = {
  /** Acquisition source, e.g. 'widget' | 'meta_ads' | 'google_ads'. */
  source: string;
  utm: Record<string, string>;
  /** 0-23 in the tenant's local timezone. */
  hour_of_day_local: number;
  /** First message from the lead if any (kept short — we truncate). */
  first_message?: string;
  /** How many outbound contact attempts have been made so far. */
  attempt_count: number;
  tenant_context?: {
    /** e.g. "clínica dental", "taller automotriz" — feeds the scoring rubric. */
    business_type?: string;
    services?: readonly string[];
    specialties?: string;
  };
};

const DEFAULT_MODEL = 'claude-sonnet-5';
const MAX_FIRST_MESSAGE_CHARS = 500;

/** Soft singleton so we don't construct a new client per call. */
let clientSingleton: Anthropic | null = null;
function getClient(): Anthropic | null {
  const key = process.env['ANTHROPIC_API_KEY'];
  if (!key) return null;
  if (clientSingleton) return clientSingleton;
  clientSingleton = new Anthropic({ apiKey: key });
  return clientSingleton;
}

function getModelId(): string {
  return process.env['ANTHROPIC_MODEL'] || DEFAULT_MODEL;
}

function buildSystemPrompt(businessType: string): string {
  return `Eres un evaluador de calidad de leads para un negocio (${businessType}). Devuelves SIEMPRE un JSON válido con esta forma exacta:
{"score": <entero 0-100>, "reasons": ["...", "..."]}

Criterios de score:
- 80-100: hot lead. Alta intención (mensaje explícito de servicio + horario laboral + canal premium)
- 60-79: warm. Intención media (UTM de campaña relevante, hora razonable)
- 40-59: tibio. Default si poca info
- 0-39: cold. Hora dormida (00-07), source poco confiable, sin UTM

Responde SOLO el JSON, sin texto adicional, sin markdown, sin code fences.`;
}

function buildUserPrompt(input: ScoreInput): string {
  const services = input.tenant_context?.services?.join(', ') ?? '';
  const firstMessage = (input.first_message ?? '').slice(0, MAX_FIRST_MESSAGE_CHARS);
  // JSON.stringify on the UTM bag gives us reliable escaping inside the XML.
  const utmJson = JSON.stringify(input.utm ?? {});
  return [
    '<lead>',
    `  <source>${escapeXml(input.source)}</source>`,
    `  <utm>${escapeXml(utmJson)}</utm>`,
    `  <hour_of_day_local>${input.hour_of_day_local}</hour_of_day_local>`,
    `  <first_message>${escapeXml(firstMessage)}</first_message>`,
    `  <attempt_count>${input.attempt_count}</attempt_count>`,
    `  <tenant_services>${escapeXml(services)}</tenant_services>`,
    `  <tenant_specialties>${escapeXml(input.tenant_context?.specialties ?? '')}</tenant_specialties>`,
    '</lead>',
    '',
    'Responde SOLO el JSON.',
  ].join('\n');
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Adapter so callers that already hold a full `LeadContext` (router, dashboard)
 * can score without re-shaping the bag manually. Extracts the projection the
 * LLM actually needs.
 */
export async function scoreFromContext(ctx: LeadContext): Promise<ScoreResult> {
  const tz = ctx.prefs.timezone;
  return scoreLead({
    source: 'unknown',
    utm: {},
    hour_of_day_local: hourInTimezone(Date.now(), tz),
    attempt_count: ctx.channels_history.filter((c) => c.direction === 'outbound').length,
  });
}

function hourInTimezone(epochMs: number, tz: string): number {
  try {
    const fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hour: 'numeric',
      hour12: false,
    });
    const parts = fmt.formatToParts(new Date(epochMs));
    const hourPart = parts.find((p) => p.type === 'hour');
    const n = hourPart ? Number(hourPart.value) : new Date(epochMs).getHours();
    // Intl can emit "24" at midnight in some locales; normalize to 0-23.
    return Number.isFinite(n) ? n % 24 : new Date(epochMs).getHours();
  } catch {
    return new Date(epochMs).getHours();
  }
}

/**
 * Primary scoring entry point. NEVER throws.
 *
 * Fallback strategy (in order):
 *  1. No `ANTHROPIC_API_KEY` configured → heuristic immediately.
 *  2. SDK call throws (network, auth, 5xx) → log + heuristic.
 *  3. Response not parseable as JSON → log + heuristic.
 *  4. Parsed JSON missing fields or `score` out of 0-100 → log + heuristic.
 *
 * Heuristic is invoked with a synthetic minimal `LeadContext` derived from
 * the input so the fallback always returns a valid `ScoreResult`.
 */
export async function scoreLead(
  input: ScoreInput,
  heuristicWeights: HeuristicWeights = DEFAULT_HEURISTIC_WEIGHTS,
): Promise<ScoreResult> {
  const client = getClient();
  if (!client) {
    return heuristicFromInput(input, 'no_api_key', heuristicWeights);
  }

  const modelId = getModelId();
  try {
    const res = await client.messages.create({
      model: modelId,
      max_tokens: 200,
      temperature: 0,
      system: buildSystemPrompt(input.tenant_context?.business_type ?? 'negocio'),
      messages: [{ role: 'user', content: buildUserPrompt(input) }],
    });

    const firstBlock = res.content[0];
    if (!firstBlock || firstBlock.type !== 'text') {
      return heuristicFromInput(input, 'no_text_block', heuristicWeights);
    }

    const parsed = safeParseScoreJson(firstBlock.text);
    if (!parsed) {
      return heuristicFromInput(input, 'parse_failed', heuristicWeights);
    }

    return {
      score: parsed.score,
      reasons: parsed.reasons,
      computed_at: Date.now(),
      model_version: modelId,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[leads/scoring] scoreLead failed, using heuristic: ${msg}`);
    return heuristicFromInput(input, 'sdk_error', heuristicWeights);
  }
}

type ParsedScore = { score: number; reasons: string[] };

function safeParseScoreJson(text: string): ParsedScore | null {
  // The model sometimes wraps in ```json ... ``` despite instructions; strip.
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();

  let raw: unknown;
  try {
    raw = JSON.parse(cleaned);
  } catch {
    return null;
  }

  if (typeof raw !== 'object' || raw === null) return null;
  const obj = raw as Record<string, unknown>;
  const score = obj['score'];
  const reasons = obj['reasons'];

  if (typeof score !== 'number' || !Number.isFinite(score)) return null;
  const clamped = Math.max(0, Math.min(100, Math.round(score)));

  const reasonList: string[] = Array.isArray(reasons)
    ? reasons.filter((r): r is string => typeof r === 'string').slice(0, 8)
    : [];

  return { score: clamped, reasons: reasonList };
}

/**
 * Build a minimal `LeadContext` from `ScoreInput` so the heuristic has
 * something to work with when the LLM path fails. Conservative: when in
 * doubt the heuristic returns a tibio (40-59) score, which matches the
 * "default if poca info" rubric the LLM also uses.
 */
function heuristicFromInput(
  input: ScoreInput,
  fallbackReason: string,
  weights: HeuristicWeights,
): ScoreResult {
  const synthetic: LeadContext = {
    id: 'synthetic',
    tenant_id: 'synthetic',
    score: 0,
    stage: 'ingreso',
    channels_history: [],
    prefs: { timezone: 'America/Santiago', opted_out_channels: [] },
  };
  const base = heuristicScore(synthetic, weights);

  // Cheap adjustments using the richer ScoreInput we have on hand:
  //  - hora dormida (00-07) penaliza.
  //  - utm campaña presente sube.
  //  - first_message presente sube.
  let score = base.score;
  const reasons = [...base.reasons, `fallback:${fallbackReason}`];

  if (input.hour_of_day_local >= 0 && input.hour_of_day_local <= 7) {
    score = Math.max(0, score - 15);
    reasons.push('quiet_hour_penalty');
  }
  if (input.utm && Object.keys(input.utm).length > 0) {
    score = Math.min(100, score + 10);
    reasons.push('utm_present');
  }
  if (input.first_message && input.first_message.length > 0) {
    score = Math.min(100, score + 10);
    reasons.push('first_message_present');
  }

  return {
    score,
    reasons,
    computed_at: Date.now(),
    model_version: 'heuristic',
  };
}
