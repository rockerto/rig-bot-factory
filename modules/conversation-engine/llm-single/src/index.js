// conversation-engine/llm-single — un solo LLM, sin guardrails, proveedor configurable por env.
const OpenAI = require('openai');

const DEEPSEEK_BASE_URL = 'https://api.deepseek.com/v1';

let client = null;
let clientProvider = null;

function getClient(provider) {
  if (client && clientProvider === provider) return client;

  const apiKey = provider === 'deepseek' ? process.env.DEEPSEEK_API_KEY : process.env.OPENAI_API_KEY;
  if (!apiKey) return null;

  const options = { apiKey };
  if (provider === 'deepseek') options.baseURL = DEEPSEEK_BASE_URL;

  client = new OpenAI(options);
  clientProvider = provider;
  return client;
}

/**
 * @param {object} params
 * @param {Array<{role: string, content: string}>} params.messages - historial de conversación (sin el system prompt).
 * @param {object} params.config - config.get del cliente: systemPrompt, model, temperature, maxTokens, maxHistoryLength.
 * @returns {Promise<string>}
 */
async function reply({ messages = [], config = {} }) {
  const provider = (process.env.LLM_PROVIDER || 'openai').toLowerCase();
  const model = config.model || process.env.LLM_MODEL || 'gpt-4o-mini';

  const openaiClient = getClient(provider);
  if (!openaiClient) {
    console.error(`[conversation-engine/llm-single] falta API key para provider "${provider}"`);
    return 'Lo siento, hay un problema de configuración con el servicio de IA.';
  }

  const maxHistoryLength = config.maxHistoryLength || 10;
  const recentHistory = messages.slice(-maxHistoryLength);

  const payload = {
    model,
    messages: [{ role: 'system', content: config.systemPrompt || '' }, ...recentHistory],
    temperature: config.temperature ?? 0.6,
    max_tokens: config.maxTokens ?? 250,
  };

  try {
    const response = await openaiClient.chat.completions.create(payload);
    const botReply = response.choices?.[0]?.message?.content?.trim();
    return botReply || 'Lo siento, no pude generar una respuesta en este momento.';
  } catch (error) {
    console.error('[conversation-engine/llm-single] error llamando al LLM:', error);
    return 'Lo siento, ocurrió un error de conexión con el servicio de IA.';
  }
}

module.exports = { reply };
