export type IntentKind = 'simple' | 'complejo' | 'fuera_dominio' | 'humano';

export interface IntentClassification {
  intent: IntentKind;
  complexity: number; // 0-10
  confidence: number; // 0-1
}

export interface ChatHistoryMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface RagChunk {
  id: string;
  text: string;
  similarity: number;
  metadata?: Record<string, unknown>;
}

export interface RagResult {
  similarityMax: number;
  chunks: RagChunk[];
}

/** Contrato del módulo rag.retrieve del que depende este engine (inyectado por el assembler). */
export type RetrieveFn = (query: string, topK: number) => Promise<RagResult>;

export interface RagRestrictedConfig {
  /** Prompt de dominio del bot: qué sabe, reglas defensivas, tono. Se envía cacheado (cache_control ephemeral). */
  systemPrompt?: string;
  classifierPrompt?: string;
  guardrailMessage?: string;
  handoffMessage?: string;
  topKSimple?: number;
  topKComplex?: number;
  complexityThreshold?: number;
  modelSimple?: string;
  modelComplex?: string;
  maxTokens?: number;
}

export interface RagRestrictedParams {
  userMessage: string;
  history?: ChatHistoryMessage[];
  /** config.get del bot, ya resuelto por el assembler. */
  config: RagRestrictedConfig;
  /** rag.retrieve del módulo de retrieval con el que se compone este engine. */
  retrieve: RetrieveFn;
}

export interface RagRestrictedResult {
  response: string;
  intent: IntentKind;
  complexity: number;
  modelUsed: string | null;
  similarityMax: number;
}
