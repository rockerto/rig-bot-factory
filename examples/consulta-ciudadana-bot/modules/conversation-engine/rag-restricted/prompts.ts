/**
 * Prompt corto para el router classifier. Genérico — sin dominio ni marca:
 * el dominio real de conocimiento lo define config.systemPrompt.
 */
export const DEFAULT_CLASSIFIER_PROMPT = `Eres un clasificador de intenciones para un asistente virtual de atención restringida a un dominio de conocimiento específico. Analiza el mensaje del usuario y clasifícalo.

Intents posibles:
- "simple": consulta directa que se puede responder con una búsqueda simple en la base de conocimiento.
- "complejo": consulta con interpretación ambigua, contexto extenso, o un caso específico que requiere mayor razonamiento.
- "fuera_dominio": consulta que no corresponde al dominio de conocimiento del bot.
- "humano": el usuario pide explícitamente hablar con una persona.

Responde SIEMPRE llamando al tool "classify_intent" con los campos intent, complexity (0-10), confidence (0-1).`;

export const DEFAULT_GUARDRAIL_MESSAGE =
  'Solo puedo ayudarte con consultas relacionadas a este servicio. Para otras consultas, por favor contacta directamente a nuestro equipo.';

export const DEFAULT_HANDOFF_MESSAGE =
  'Por supuesto. Te estoy conectando con un miembro de nuestro equipo. En breve te responderá desde este mismo chat.';

export const DEFAULT_SYSTEM_PROMPT =
  'Eres un asistente virtual. Responde SIEMPRE basándote únicamente en el contexto que se te provee. Si el contexto no contiene la información solicitada, dilo explícitamente en vez de inventar una respuesta.';
