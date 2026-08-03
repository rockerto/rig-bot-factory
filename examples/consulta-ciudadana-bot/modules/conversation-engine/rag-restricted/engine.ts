import Anthropic from '@anthropic-ai/sdk';
import { classifyIntent } from './classifier';
import { generateReply } from './generator';
import {
  DEFAULT_CLASSIFIER_PROMPT,
  DEFAULT_GUARDRAIL_MESSAGE,
  DEFAULT_HANDOFF_MESSAGE,
  DEFAULT_SYSTEM_PROMPT,
} from './prompts';
import type { RagRestrictedParams, RagRestrictedResult } from './types';

const MODEL_SIMPLE_DEFAULT = process.env['ANTHROPIC_MODEL_SIMPLE'] ?? 'claude-haiku-4-5-20251001';
const MODEL_COMPLEX_DEFAULT = process.env['ANTHROPIC_MODEL_COMPLEX'] ?? 'claude-sonnet-4-6';
const TOP_K_SIMPLE_DEFAULT = 10;
const TOP_K_COMPLEX_DEFAULT = 15;
const COMPLEXITY_THRESHOLD_DEFAULT = 6;
const MAX_TOKENS_DEFAULT = 1500;

let client: Anthropic | null = null;

function getClient(): Anthropic | null {
  if (client) return client;
  const apiKey = process.env['ANTHROPIC_API_KEY'];
  if (!apiKey) return null;
  client = new Anthropic({ apiKey });
  return client;
}

/**
 * chat.reply.rag — router de intención + RAG restringido a dominio.
 *
 * Router (Haiku, tool_choice forzado): simple | complejo | fuera_dominio | humano.
 * - fuera_dominio / humano → mensaje fijo, sin llamar a retrieve() ni al LLM de generación.
 * - simple  → retrieve() topKSimple (default 10) + modelo "simple" (Haiku).
 * - complejo (complexity >= complexityThreshold) → retrieve() topKComplex (default 15) + modelo "complejo" (Sonnet).
 *
 * Nunca lanza: sin ANTHROPIC_API_KEY, o si retrieve()/generateReply() fallan,
 * degrada a un mensaje de disculpa.
 */
export async function chatReplyRag(params: RagRestrictedParams): Promise<RagRestrictedResult> {
  const anthropic = getClient();
  if (!anthropic) {
    console.error('[conversation-engine/rag-restricted] falta ANTHROPIC_API_KEY');
    return {
      response: 'Lo siento, hay un problema de configuración con el servicio de IA.',
      intent: 'simple',
      complexity: 0,
      modelUsed: null,
      similarityMax: 0,
    };
  }

  const cfg = params.config;
  const history = params.history ?? [];
  const historyText = history.slice(-5).map((m) => `${m.role}: ${m.content}`);
  const classifierModel = cfg.modelSimple ?? MODEL_SIMPLE_DEFAULT;

  const classification = await classifyIntent(
    anthropic,
    classifierModel,
    params.userMessage,
    historyText,
    cfg.classifierPrompt ?? DEFAULT_CLASSIFIER_PROMPT,
  );

  if (classification.intent === 'fuera_dominio') {
    return {
      response: cfg.guardrailMessage ?? DEFAULT_GUARDRAIL_MESSAGE,
      intent: classification.intent,
      complexity: classification.complexity,
      modelUsed: null,
      similarityMax: 0,
    };
  }

  if (classification.intent === 'humano') {
    return {
      response: cfg.handoffMessage ?? DEFAULT_HANDOFF_MESSAGE,
      intent: classification.intent,
      complexity: classification.complexity,
      modelUsed: null,
      similarityMax: 0,
    };
  }

  const threshold = cfg.complexityThreshold ?? COMPLEXITY_THRESHOLD_DEFAULT;
  const isComplex = classification.complexity >= threshold;
  const topK = isComplex ? (cfg.topKComplex ?? TOP_K_COMPLEX_DEFAULT) : (cfg.topKSimple ?? TOP_K_SIMPLE_DEFAULT);
  const model = isComplex ? (cfg.modelComplex ?? MODEL_COMPLEX_DEFAULT) : (cfg.modelSimple ?? MODEL_SIMPLE_DEFAULT);

  try {
    const rag = await params.retrieve(params.userMessage, topK);
    const ragContext = rag.chunks.map((c, i) => `[${i + 1}] ${c.text}`).join('\n\n');

    const generated = await generateReply(anthropic, {
      systemPrompt: cfg.systemPrompt ?? DEFAULT_SYSTEM_PROMPT,
      ragContext,
      userMessage: params.userMessage,
      history,
      model,
      maxTokens: cfg.maxTokens ?? MAX_TOKENS_DEFAULT,
    });

    return {
      response: generated.content,
      intent: classification.intent,
      complexity: classification.complexity,
      modelUsed: generated.model,
      similarityMax: rag.similarityMax,
    };
  } catch (err) {
    console.error('[conversation-engine/rag-restricted] generate error:', err);
    return {
      response: 'Lo siento, ocurrió un error generando la respuesta. Intenta nuevamente en un momento.',
      intent: classification.intent,
      complexity: classification.complexity,
      modelUsed: null,
      similarityMax: 0,
    };
  }
}
