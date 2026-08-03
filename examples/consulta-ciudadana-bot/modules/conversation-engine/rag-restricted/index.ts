export { chatReplyRag } from './engine';
export { classifyIntent } from './classifier';

import { chatReplyRag as _chatReplyRag } from './engine';
import type { RetrieveFn } from './types';

/**
 * Contrato uniforme conversation-engine: reply({messages, config, deps}).
 * deps.retrieve la inyecta el wiring generado por el assembler (rag.retrieve);
 * sin retriever degrada a corpus vacío (el engine antepone su fallback seguro).
 */
export async function reply(params: {
  messages: Array<{ role: string; content: string }>;
  config?: Record<string, unknown>;
  deps?: { retrieve?: RetrieveFn };
}): Promise<string> {
  const messages = params.messages ?? [];
  const lastUser = [...messages].reverse().find((m) => m.role === 'user');
  const history = messages
    .slice(0, -1)
    .filter((m) => m.role === 'user' || m.role === 'assistant') as Array<{
    role: 'user' | 'assistant';
    content: string;
  }>;
  const emptyRetrieve: RetrieveFn = async () => ({ similarityMax: 0, chunks: [] });
  const result = await _chatReplyRag({
    userMessage: lastUser?.content ?? '',
    history,
    config: (params.config ?? {}) as never,
    retrieve: params.deps?.retrieve ?? emptyRetrieve,
  });
  return result.response;
}
export { generateReply } from './generator';
export {
  DEFAULT_CLASSIFIER_PROMPT,
  DEFAULT_GUARDRAIL_MESSAGE,
  DEFAULT_HANDOFF_MESSAGE,
  DEFAULT_SYSTEM_PROMPT,
} from './prompts';
export type {
  IntentKind,
  IntentClassification,
  ChatHistoryMessage,
  RagChunk,
  RagResult,
  RetrieveFn,
  RagRestrictedConfig,
  RagRestrictedParams,
  RagRestrictedResult,
} from './types';
