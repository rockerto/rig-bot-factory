'use strict';

/**
 * Composición explícita por convención de rutas. Cada pieza es opcional:
 * si un módulo no fue montado en este bot, el paso correspondiente se salta.
 *
 *   modules/config/<nombre>/src              -> getConfig(clientId)
 *   modules/session/<nombre>/src             -> getSession(sessionId, clientId), appendMessage(sessionId, clientId, messages)
 *   modules/leads/<nombre>/src               -> detectAndCapture({ message, session, config }) / persistLead(lead)
 *   modules/conversation-engine/<nombre>/src -> reply({ messages, config })
 */

const fs = require('fs');
const path = require('path');

const ROOT = __dirname;

// Post-ensamblado el entry vive en modules/<fn>/<nombre>/index.js (assemble copia
// el src/ del módulo al mount); src/index.js queda como fallback para dev in-repo.
function entryDir(moduleDir) {
  if (fs.existsSync(path.join(moduleDir, 'index.js'))) return moduleDir;
  const srcDir = path.join(moduleDir, 'src');
  if (fs.existsSync(path.join(srcDir, 'index.js'))) return srcDir;
  return null;
}

function firstModuleSrc(functionDir) {
  const base = path.join(ROOT, 'modules', functionDir);
  if (!fs.existsSync(base)) return null;
  const entries = fs.readdirSync(base, { withFileTypes: true }).filter((e) => e.isDirectory()).sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const dir = entryDir(path.join(base, entry.name));
    if (dir) return dir;
  }
  return null;
}

function safeRequire(dir) {
  if (!dir) return null;
  try {
    return require(dir);
  } catch (err) {
    console.error(`[wiring] error cargando ${dir}: ${err.message}`);
    return null;
  }
}

const configModule = safeRequire(firstModuleSrc('config'));
const sessionModule = safeRequire(firstModuleSrc('session'));
const leadsModule = safeRequire(firstModuleSrc('leads'));
const engineModule = safeRequire(firstModuleSrc('conversation-engine'));

async function handleChat({ clientId, sessionId, message }) {
  if (!engineModule || typeof engineModule.reply !== 'function') {
    const err = new Error('No hay conversation-engine montado en este bot.');
    err.status = 501;
    throw err;
  }

  const config = configModule && typeof configModule.getConfig === 'function'
    ? await configModule.getConfig(clientId)
    : {};

  let session = { sessionId, messages: [] };
  if (sessionModule && typeof sessionModule.getSession === 'function') {
    session = (await sessionModule.getSession(sessionId, clientId)) || session;
  }

  if (leadsModule && typeof leadsModule.detectAndCapture === 'function') {
    await leadsModule.detectAndCapture({ message, session, config });
  }

  const messages = [...(session.messages || []), { role: 'user', content: message }];
  const replyText = await engineModule.reply({ messages, config });

  if (sessionModule && typeof sessionModule.appendMessage === 'function') {
    await sessionModule.appendMessage(session.sessionId || sessionId, clientId, [
      { role: 'user', content: message },
      { role: 'assistant', content: replyText },
    ]);
  }

  return { reply: replyText, sessionId: session.sessionId || sessionId || null };
}

module.exports = { handleChat };
