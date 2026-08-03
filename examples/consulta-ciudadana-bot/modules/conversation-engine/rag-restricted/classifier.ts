import Anthropic from '@anthropic-ai/sdk';
import type { IntentClassification, IntentKind } from './types';
import { DEFAULT_CLASSIFIER_PROMPT } from './prompts';

const CLASSIFY_TOOL: Anthropic.Tool = {
  name: 'classify_intent',
  description: 'Clasifica la intención del mensaje del usuario',
  input_schema: {
    type: 'object',
    properties: {
      intent: { type: 'string', enum: ['simple', 'complejo', 'fuera_dominio', 'humano'] },
      complexity: { type: 'number', minimum: 0, maximum: 10 },
      confidence: { type: 'number', minimum: 0, maximum: 1 },
    },
    required: ['intent', 'complexity', 'confidence'],
  },
};

/**
 * Router classifier: tool_choice forzado → JSON estricto, sin parsear texto
 * libre. Nunca lanza: ante error de API o respuesta sin tool_use, degrada a
 * intent "simple".
 */
export async function classifyIntent(
  client: Anthropic,
  model: string,
  userMessage: string,
  history: string[],
  classifierPrompt: string = DEFAULT_CLASSIFIER_PROMPT,
): Promise<IntentClassification> {
  const userContent = `Mensaje del usuario: "${userMessage}"\n\nHistorial reciente:\n${history.slice(-5).join('\n')}`;

  try {
    const response = await client.messages.create({
      model,
      max_tokens: 200,
      system: classifierPrompt,
      tools: [CLASSIFY_TOOL],
      tool_choice: { type: 'tool', name: 'classify_intent' },
      messages: [{ role: 'user', content: userContent }],
    });

    const toolUse = response.content.find((b) => b.type === 'tool_use');
    if (toolUse && toolUse.type === 'tool_use') {
      const input = toolUse.input as { intent: IntentKind; complexity: number; confidence: number };
      return {
        intent: input.intent,
        complexity: Math.max(0, Math.min(10, input.complexity)),
        confidence: Math.max(0, Math.min(1, input.confidence)),
      };
    }

    return { intent: 'simple', complexity: 5, confidence: 0.5 };
  } catch (err) {
    console.error('[conversation-engine/rag-restricted] classify error:', err);
    return { intent: 'simple', complexity: 5, confidence: 0.3 };
  }
}
