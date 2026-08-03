"use strict";

// Margen bajo el límite duro de Telegram (4096) para no cortar entidades HTML al borde.
const DEFAULT_MAX_MSG_LENGTH = 4000;

function apiBase() {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    throw new Error(
      "TELEGRAM_BOT_TOKEN no configurado: define esta env var antes de llamar sendMessage()."
    );
  }
  return `https://api.telegram.org/bot${token}`;
}

// Los nombres/textos con datos externos traen *, _, [, ] y ` que rompen el
// parser Markdown de Telegram. En HTML solo hay que escapar 3 caracteres —
// por eso este módulo siempre envía HTML, nunca Markdown.
function escapeHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function stripHtml(s) {
  return String(s ?? "")
    .replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

// Divide en trozos <= max cortando en saltos de línea, nunca al medio de
// una entidad de formato.
function chunkMessage(text, max = DEFAULT_MAX_MSG_LENGTH) {
  const str = String(text ?? "");
  if (str.length <= max) return [str];
  const chunks = [];
  let current = "";
  for (const line of str.split("\n")) {
    if (current.length + line.length + 1 > max) {
      if (current) chunks.push(current);
      current = line.length > max ? line.slice(0, max) : line;
    } else {
      current = current ? `${current}\n${line}` : line;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

async function postChunk(chatId, text, parseMode) {
  const body = {
    chat_id: chatId,
    text,
    disable_web_page_preview: true,
  };
  if (parseMode) body.parse_mode = parseMode;

  const res = await fetch(`${apiBase()}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (res.ok) return { ok: true };
  let err = {};
  try {
    err = await res.json();
  } catch {}
  return { ok: false, status: res.status, description: err?.description || "" };
}

/**
 * Envía un mensaje a un chat de Telegram, partiéndolo si excede el límite.
 * GOTCHA: parse_mode con entidades mal cerradas (*_[) da 400 silencioso —
 * por eso siempre se usa HTML (el caller debe pasar el texto ya escapado
 * con escapeHtml donde corresponda) y, si igual falla el parseo, se
 * reintenta el trozo sin formato antes de darlo por perdido.
 * @param {string|number} chatId
 * @param {string} html
 * @returns {Promise<boolean>}
 */
async function sendMessage(chatId, html) {
  try {
    for (const chunk of chunkMessage(html)) {
      let result = await postChunk(chatId, chunk, "HTML");

      if (
        !result.ok &&
        result.status === 400 &&
        /parse|entit/i.test(result.description)
      ) {
        console.warn(
          `sendMessage: parse error, reenviando sin formato (chatId=${chatId}): ${result.description}`
        );
        result = await postChunk(chatId, stripHtml(chunk), undefined);
      }

      if (!result.ok) {
        console.error(
          `sendMessage Error (chatId=${chatId}): ${result.status} ${result.description}`
        );
        return false;
      }
    }
    return true;
  } catch (error) {
    console.error(`sendMessage Error (chatId=${chatId}):`, error.message);
    return false;
  }
}

module.exports = { sendMessage, escapeHtml, chunkMessage };
