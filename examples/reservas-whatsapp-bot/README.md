# base/node-serverless

Raíz del bot ensamblado: servidor Express (`server.js`) + wiring por convención (`wiring.js`).

`wiring.js` no importa nombres de módulo fijos: busca en `modules/<funcion>/*/src/index.js`
(config, session, leads, conversation-engine) y usa el primero que encuentre. Cada pieza
es opcional — si el assembler no montó esa función, el paso se salta en silencio.

Flujo completo en `POST /api/chat`: `getConfig(clientId)` → `getSession(sessionId, clientId)`
→ `detectAndCapture` (si hay módulo de leads) → `reply({ messages, config })` → `appendMessage`
→ `{ reply, sessionId }`. Si no hay `conversation-engine` montado, responde 501 explicando qué falta.

`GET /api/widget` delega a `modules/widget/embed-core/src` si existe (`widgetHandler(req, res)`);
si no, 404. `GET /health` lee `bot.config.json` (lo escribe el assembler) para reportar `bot_id`.
