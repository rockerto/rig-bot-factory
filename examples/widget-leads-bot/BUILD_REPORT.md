# Bot ensamblado · widget-leads-bot

- Escenario: widget-leads
- Base: base/node-serverless
- Módulos: auth/firebase-admin, config/client-config, conversation-engine/llm-single, leads/capture-simple, session/ttl-memory, widget/embed-core

## Próximos pasos
1. `cp .env.schema .env.local` y completar las variables
2. `npm install`
3. `npm run dev`

## Gotchas heredados
- [base/node-serverless] server.js y widget.js de rigbot-deepseek eran handlers Next.js (pages/api/*.js) acoplados a Firestore/firebase-admin; este módulo NO es un port literal, es la misma forma (chat handler + widget loader) reimplementada como servidor Express standalone sin credenciales hardcodeadas.
- [base/node-serverless] wiring.js resuelve módulos por convención de carpetas (modules/<funcion>/*/src/index.js), no por nombre fijo — si dos módulos de la misma función están montados, toma el primero en orden alfabético de readdirSync.
- [base/node-serverless] cada pieza del flujo (config/session/leads) es opcional y degrada con gracia; solo conversation-engine es indispensable — sin él, POST /api/chat responde 501.
- [base/node-serverless] GET /api/widget asume que el módulo widget expone modules/widget/embed-core/src con export widgetHandler(req, res); si el nombre del módulo widget montado es distinto, este endpoint no lo encuentra.
- [auth/firebase-admin] firebase-admin 13.8.0, no 14.x (rompe en serverless del ecosistema RIG)
- [auth/firebase-admin] ignoreUndefinedProperties: true es obligatorio en settings() de Firestore — sin esto, cualquier campo undefined revienta la escritura
- [auth/firebase-admin] getAdmin()/getFirestore() deben invocarse dentro de handlers, nunca en scope global de otro módulo — evita que bundlers dejen la app parcialmente inicializada
- [auth/firebase-admin] isConfigured() debe consultarse antes de asumir que Firestore está disponible; getAdmin() lanza recién al primer uso real, nunca en require()
- [config/client-config] Firestore es opcional en tiempo de require: el módulo auth/firebase-admin se carga lazy vía require relativo dentro de un try/catch — si no está montado o sin credenciales, getConfig() degrada a bot.config.json (slots.brand_name/system_prompt) sin lanzar excepción.
- [config/client-config] Patrón heredado de los 3 orígenes: coacción numérica con `Number(x) || default` — un 0 explícito en Firestore (ej. calendarQueryDays: 0) colapsa al default, no es bug, es el comportamiento probado en producción.
- [config/client-config] PLAN_LIMITS con nombres de plan de marca (rig-pro/rig-alpha/rig-legend/zero) es específico de RIG y NO se portó — limits expone solo campos genéricos (plan crudo, maxSuggestions, calendarQueryDays, calendarMaxUserRequestDays).
- [config/client-config] raw es el doc crudo de clients/{clientId} tal cual viene de Firestore (o null en fallback) — quien llame a getConfig() no debe asumir que todos sus campos existen.
- [conversation-engine/llm-single] Sin guardrails: es el tier libre-creativo. Para dominio restringido usar conversation-engine/rag-restricted.
- [conversation-engine/llm-single] El system prompt completo (incluyendo branding, precios, dirección, etc.) lo arma el módulo config antes de llamar reply(); este módulo solo concatena config.systemPrompt como mensaje system.
- [conversation-engine/llm-single] DeepSeek usa la misma API compatible OpenAI cambiando baseURL a https://api.deepseek.com/v1 — un solo cliente OpenAI SDK sirve para ambos proveedores.
- [conversation-engine/llm-single] maxHistoryLength default 10 mensajes (recorta el historial antes de enviarlo, igual que los handlers originales).
- [conversation-engine/llm-single] temperature default 0.6 y max_tokens default 250 heredados de producción (zero/deepseek) — ajustables vía config.
- [conversation-engine/llm-single] El cliente del SDK se inicializa lazy en la primera llamada a reply(), nunca en require-time — require() sin env vars no lanza.
- [conversation-engine/llm-single] Si falta la API key del proveedor activo, reply() devuelve un string de disculpa en vez de lanzar excepción (igual que el comportamiento original en producción).
- [leads/capture-simple] detectAndCapture() es pura y síncrona: no hace I/O ni conoce Firestore. La única función con efectos es persistLead(), y sigue siendo sin credenciales seguro (require lazy con try/catch de modules/auth/firebase-admin, vía la ruta relativa que asume el layout ensamblado modules/<funcion>/<nombre>/, no el layout del monorepo factory).
- [leads/capture-simple] sin clientId o sin auth/firebase-admin configurado, persistLead() degrada a console.log('[LEAD]', JSON) — esto es el comportamiento esperado (demo/onboarding), no un error a silenciar.
- [leads/capture-simple] el módulo NO decide CUÁNDO ofrecer la captura (eso depende de heurísticas de turno/calendario que viven en el conversation-engine); el caller arranca el flujo escribiendo state.step = STEPS.OFFERED (o directo AWAITING_NAME) y usa DEFAULT_PROMPTS.offer como texto de la oferta.
- [leads/capture-simple] parseIntelligentLeadData es heurística por regex (sin LLM), heredada tal cual del origen: el regex de teléfono asume formato chileno (+56 9 XXXX XXXX) y el de nombre solo despeja 3 prefijos ('soy ', 'me llamo ', 'mi nombre es'); un mensaje como 'soy Ana, mi teléfono es 987654321' captura el teléfono pero arrastra el resto de la frase como nombre — limitación conocida del origen, no introducida en la extracción.
- [leads/capture-simple] en el paso 'offered', una respuesta ambigua (ni afirmativa, ni negativa, ni con nombre/contacto detectable) mueve el estado a POSTPONED con capturing:false y prompt:null — el caller debe entonces tratar ese mensaje como consulta general (igual que el original, que delegaba a isCalendarQuery/LLM antes de decidir posponer; esa señal externa no se portó porque pertenece a otros módulos).
- [leads/capture-simple] el objeto lead que retorna detectAndCapture al completar AWAITING_MESSAGE no se persiste solo — el caller debe invocar persistLead(lead, { clientId }) explícitamente.
- [session/ttl-memory] Sin FIREBASE_SERVICE_ACCOUNT_JSON ni GOOGLE_APPLICATION_CREDENTIALS, el módulo cae a un Map en memoria — funciona para desarrollo local o demos, pero NO sobrevive un restart/redeploy del proceso (lección Railway del ecosistema: in-memory se pierde en cada cold start). Para producción, configurar Firestore.
- [session/ttl-memory] El TTL es de INACTIVIDAD, no absoluto: cada appendMessage/setState reinicia el conteo (lastActivity se actualiza en cada escritura). Una conversación activa nunca expira.
- [session/ttl-memory] sessionId es un string arbitrario que el caller define — el módulo no asume canal (WhatsApp, web, Telegram); el origen prefijaba por canal (ej. 'wa:<phone>', 'ig:<id>') para namespacing dentro de la misma colección.
- [session/ttl-memory] Si Firestore está configurado pero una llamada falla (red, permisos), getSession/appendMessage/setState hacen fail-open con console.warn y NO lanzan — el caller nunca ve una excepción por esto, pero tampoco hay fallback silencioso a memoria (evita dual-write inconsistente).
- [session/ttl-memory] getSession() sobre una sesión inexistente devuelve {messages: [], state: null, expiresAt} ya calculado a partir de 'ahora' — no lanza y no requiere que el caller distinga 'nueva' de 'existente'.
- [session/ttl-memory] firebase-admin 13.x, no 14.x (rompe en serverless del ecosistema RIG).
- [widget/embed-core] el bundle client-side (widget-core.js) NO trae backend URL hardcodeada: lee window.__RIGBOT_CONFIG.apiUrl, que widgetHandler arma en request-time como `${proto}://${req.headers.host}/api/chat` — si el bot corre detrás de un proxy que no setea x-forwarded-proto, cae a 'https' por default.
- [widget/embed-core] widgetHandler concatena un snippet `window.__RIGBOT_CONFIG = {...}` seguido del contenido íntegro de widget-core.js en una sola respuesta JS — no hay una segunda ruta que sirva widget-core.js por separado; si el caller espera dos <script> tags (loader + core) como en el origen, no aplica aquí.
- [widget/embed-core] color primario solo se acepta si matchea ^#[0-9a-fA-F]{6}$ (query param ?color=); cualquier otro valor cae al default neutro #0f172a — evita inyección de CSS arbitrario vía query string.
- [widget/embed-core] el verde de WhatsApp (#25D366) queda hardcodeado a propósito: es el color de marca de WhatsApp, no branding del cliente — el theming por primaryColor solo toca burbuja de chat, header, botón enviar y burbuja de mensaje del usuario.
- [widget/embed-core] brand_name/welcome_message/whatsapp_number se leen de bot.config.json (slots) en process.cwd() vía fs.readFileSync; si el archivo no existe o no parsea, cae a defaults neutros sin lanzar — el módulo es import-safe y widgetHandler-safe sin ese archivo presente.
- [widget/embed-core] el payload que sendMessage() postea a apiUrl es { message, clientId, sessionId, conversationHistory, sessionState } — sessionState es un blob opaco que el widget solo pasa de ida y vuelta (lo inicializa null, lo actualiza con data.sessionState de la respuesta); este módulo no interpreta ni requiere lead-capture, así que funciona igual con o sin un módulo de leads montado.
- [widget/embed-core] sendMessage() lee data.response o, si falta, data.reply — cubre tanto el contrato original de rigbot-deepseek (response) como el de modules/base/node-serverless (reply).
