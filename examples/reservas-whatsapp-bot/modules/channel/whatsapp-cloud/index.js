// channel/whatsapp-cloud — Meta WhatsApp Cloud API: firma, verify challenge, parseo inbound, envío.
const crypto = require('crypto');

const GRAPH_VERSION = 'v22.0';

function readEnv(name) {
  const v = process.env[name];
  if (!v) throw new Error(`missing env: ${name}`);
  return v;
}

/**
 * Comparación en tiempo constante de dos strings (p.ej. verify tokens).
 * Devuelve false si alguno no es string o difieren en largo. No lanza.
 */
function safeStrEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  try {
    return crypto.timingSafeEqual(ab, bb);
  } catch {
    return false;
  }
}

/**
 * Verifica el header X-Hub-Signature-256 contra el cuerpo RAW usando
 * WHATSAPP_APP_SECRET. HMAC-SHA256, comparación timing-safe.
 * @param {Buffer|string} rawBody
 * @param {string|undefined} signatureHeader - valor de x-hub-signature-256 ("sha256=<hex>")
 * @returns {boolean}
 */
function verifyWebhookSignature(rawBody, signatureHeader) {
  const appSecret = readEnv('WHATSAPP_APP_SECRET');

  if (!signatureHeader || typeof signatureHeader !== 'string' || !signatureHeader.startsWith('sha256=')) {
    return false;
  }

  const provided = signatureHeader.slice('sha256='.length);
  const expected = crypto
    .createHmac('sha256', appSecret)
    .update(rawBody)
    .digest('hex');

  if (provided.length !== expected.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(provided, 'hex'), Buffer.from(expected, 'hex'));
  } catch {
    return false;
  }
}

/**
 * Resuelve el GET de verificación de Meta (hub.mode/hub.verify_token/hub.challenge).
 * @param {Record<string, string>} query
 * @returns {{ ok: true, challenge: string } | { ok: false }}
 */
function handleVerifyChallenge(query) {
  const mode = query?.['hub.mode'];
  const token = query?.['hub.verify_token'];
  const challenge = query?.['hub.challenge'];

  if (mode === 'subscribe' && safeStrEqual(token, process.env.WHATSAPP_VERIFY_TOKEN)) {
    return { ok: true, challenge };
  }
  return { ok: false };
}

/**
 * Parsea el body del webhook POST de WhatsApp Cloud API y extrae el primer
 * mensaje entrante. Devuelve null si el evento no trae mensajes (status
 * update, read receipt, etc.) o si no es de tipo texto.
 * @param {object} body
 * @returns {{ from: string, text: string, messageId: string, timestamp: string } | null}
 */
function parseInbound(body) {
  const value = body?.entry?.[0]?.changes?.[0]?.value;
  const message = value?.messages?.[0];
  if (!message) return null;
  if (message.type !== 'text' || !message.text?.body) return null;

  return {
    from: message.from,
    text: message.text.body,
    messageId: message.id,
    timestamp: message.timestamp,
  };
}

/**
 * Envía un mensaje de texto vía WhatsApp Cloud API.
 * @param {string} to - número en formato E.164 sin '+' (ej. "56912345678").
 * @param {string} text
 */
async function sendText(to, text) {
  const phoneNumberId = readEnv('WHATSAPP_PHONE_NUMBER_ID');
  const token = readEnv('WHATSAPP_TOKEN');

  const res = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${phoneNumberId}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to,
      type: 'text',
      text: { body: text },
    }),
  });

  const json = await res.json();
  if (!res.ok) {
    throw new Error(`whatsapp sendText failed (${res.status}): ${JSON.stringify(json)}`);
  }
  return json;
}

module.exports = {
  verifyWebhookSignature,
  handleVerifyChallenge,
  parseInbound,
  sendText,
};
