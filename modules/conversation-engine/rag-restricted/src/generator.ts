import Anthropic from '@anthropic-ai/sdk';
import type { ChatHistoryMessage } from './types';

export interface GenerateParams {
  systemPrompt: string;
  ragContext: string;
  userMessage: string;
  history: ChatHistoryMessage[];
  model: string;
  maxTokens: number;
}

export interface GenerateResult {
  content: string;
  model: string;
}

/**
 * Generación con prompt caching: systemPrompt y el contexto RAG van en
 * bloques separados con cache_control ephemeral — reduce ~90% el input cost
 * en turnos subsiguientes con el mismo systemPrompt/contexto.
 */
export async function generateReply(client: Anthropic, params: GenerateParams): Promise<GenerateResult> {
  // Bloque cache_control no está tipado en TextBlockParam de esta versión del SDK
  // pero sí es aceptado por la API — se castea recién al llamar messages.create.
  const systemBlocks: Array<{ type: 'text'; text: string; cache_control?: { type: 'ephemeral' } }> = [
    { type: 'text', text: params.systemPrompt, cache_control: { type: 'ephemeral' } },
  ];

  if (params.ragContext.length > 0) {
    systemBlocks.push({
      type: 'text',
      text: `\n\nContexto recuperado:\n\n${params.ragContext}`,
      cache_control: { type: 'ephemeral' },
    });
  }

  const messages: Anthropic.MessageParam[] = params.history.map((m) => ({
    role: m.role,
    content: m.content,
  }));
  const last = messages[messages.length - 1];
  if (!last || last.role !== 'user' || last.content !== params.userMessage) {
    messages.push({ role: 'user', content: params.userMessage });
  }

  const response = await client.messages.create({
    model: params.model,
    max_tokens: params.maxTokens,
    system: systemBlocks as Anthropic.TextBlockParam[],
    messages,
  });

  const contentBlock = response.content.find((b) => b.type === 'text');
  const text = contentBlock && contentBlock.type === 'text' ? contentBlock.text : '';

  return { content: text, model: response.model };
}
