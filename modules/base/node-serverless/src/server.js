'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const express = require('express');

const app = express();
app.use(express.json({ verify: (req, res, buf) => { req.rawBody = buf; } }));

function moduleEntry(fn, name) {
  const mount = path.join(__dirname, 'modules', fn, name);
  if (fs.existsSync(path.join(mount, 'index.js'))) return mount;
  const src = path.join(mount, 'src');
  if (fs.existsSync(path.join(src, 'index.js'))) return src;
  return null;
}

function loadBotConfig() {
  try {
    return JSON.parse(fs.readFileSync(path.join(__dirname, 'bot.config.json'), 'utf8'));
  } catch (err) {
    return {};
  }
}

// El widget se embebe en sitios de terceros: /api/chat debe aceptar cross-origin.
app.use('/api/chat', (req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'content-type');
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Private-Network', 'true');
    return res.sendStatus(204);
  }
  return next();
});

app.get('/health', (req, res) => {
  const botConfig = loadBotConfig();
  res.json({ ok: true, bot: (botConfig.slots && botConfig.slots.bot_id) || null });
});

app.post('/api/chat', async (req, res) => {
  let wiring;
  try {
    wiring = require('./wiring');
  } catch (err) {
    return res.status(501).json({ error: 'wiring no disponible', details: err.message });
  }

  const { clientId, message } = req.body || {};
  const sessionId = (req.body && req.body.sessionId) || crypto.randomUUID();
  if (!message) {
    return res.status(400).json({ error: 'falta "message" en el body' });
  }

  try {
    const botConfig = loadBotConfig();
    const result = await wiring.handleChat({
      clientId: clientId || (botConfig.slots && botConfig.slots.bot_id),
      sessionId,
      message,
    });
    return res.json(result);
  } catch (err) {
    return res.status(err.status || 500).json({ error: err.message });
  }
});

app.get('/api/widget', (req, res) => {
  const mountDir = path.join(__dirname, 'modules', 'widget', 'embed-core');
  const widgetDir = fs.existsSync(path.join(mountDir, 'index.js'))
    ? mountDir
    : path.join(mountDir, 'src');
  if (!fs.existsSync(path.join(widgetDir, 'index.js'))) {
    return res.status(404).json({ error: 'widget module no montado en este bot' });
  }

  let widgetModule;
  try {
    widgetModule = require(widgetDir);
  } catch (err) {
    return res.status(500).json({ error: 'error cargando widget module', details: err.message });
  }

  if (typeof widgetModule.widgetHandler !== 'function') {
    return res.status(404).json({ error: 'widget module no expone widgetHandler' });
  }

  return widgetModule.widgetHandler(req, res);
});

// Webhook WhatsApp: se monta solo si el módulo channel/whatsapp-cloud está presente.
const waDir = moduleEntry('channel', 'whatsapp-cloud');
if (waDir) {
  let wa = null;
  try {
    wa = require(waDir);
  } catch (err) {
    console.error(`[server] error cargando channel/whatsapp-cloud: ${err.message}`);
  }
  if (wa) {
    app.get('/webhooks/whatsapp', (req, res) => {
      const result = wa.handleVerifyChallenge(req.query);
      if (!result || !result.ok) return res.sendStatus(403);
      return res.status(200).send(result.challenge);
    });

    app.post('/webhooks/whatsapp', async (req, res) => {
      try {
        if (!wa.verifyWebhookSignature(req.rawBody, req.get('x-hub-signature-256'))) {
          return res.sendStatus(401);
        }
        const inbound = wa.parseInbound(req.body);
        res.sendStatus(200);
        if (!inbound || !inbound.text) return;
        const wiring = require('./wiring');
        const botConfig = loadBotConfig();
        const result = await wiring.handleChat({
          clientId: (botConfig.slots && botConfig.slots.bot_id) || null,
          sessionId: inbound.from,
          message: inbound.text,
        });
        await wa.sendText(inbound.from, result.reply);
      } catch (err) {
        console.error(`[webhooks/whatsapp] ${err.message}`);
        if (!res.headersSent) res.sendStatus(200);
      }
    });
  }
}

if (require.main === module) {
  const port = process.env.PORT || 3000;
  app.listen(port, () => {
    console.log(`bot escuchando en puerto ${port}`);
  });
}

module.exports = app;
