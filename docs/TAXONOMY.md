# RIG Bot Factory · Taxonomía de módulos, escenarios y constructor

Documento de referencia del núcleo de la fábrica. Deriva de las 16 fichas de linaje (`docs/fichas.json`) y se alinea con el manifest (`modules/_TEMPLATE/module.manifest.json`) y el ensamblador (`constructor/assemble.mjs`, `constructor/request.mjs`). El principio rector es la Regla 5: si código determinista puede resolver, lo resuelve el código; el LLM solo mapea lenguaje natural a escenario y llena slots.

Convención de nombres: cada módulo canónico se identifica como `<funcion>/<nombre>` y se monta en `modules/<funcion>/<nombre>/` con su `module.manifest.json`. Es deseable que varios módulos cumplan la misma función para escenarios distintos; el catálogo no los colapsa, los distingue por `scenario_fit`.

---

## 1. Taxonomía de módulos por función

Las funciones extienden el enum del manifest template (`conversation-engine`, `channel`, `widget`, `rag`, `booking`, `leads`, `dashboard`, `auth`, `notifications`, `payments`, `voice`, `funnel`, `doc-pipeline`, `safety`) con tres funciones de plomería que las fichas demuestran como transversales: **`base`** (esqueleto/runtime, la raíz que se copia sin `mount`), **`config`** (configuración por cliente y límites de plan) y **`session`** (memoria/persistencia de conversación).

### base — esqueleto de aplicación (raíz del bot)
Un único módulo `base` por bot; se copia a la raíz y omite `mount`. No sale directo de una ficha: se sintetiza extrayendo el esqueleto limpio de cada stack.
- `base/next-app-router` — esqueleto Next.js 15/16 App Router + TS strict. Origen: rigbot-job, rigbot-isl, rig-funnel. **Prioridad alta** (es el stack de los bots PROD).
- `base/node-serverless` — esqueleto API REST/serverless minimal para widget + webhook. Origen: rigbot-zero, rigbot-deepseek, licitabot.
- `base/python-fastapi` — esqueleto FastAPI + orquestación. Origen: rigbot-tax (LangGraph), Rigbot-voice. **Experimental**, poblar después.

### conversation-engine — motor de conversación (varios, por escenario)
Deliberadamente múltiple. Tres tiers distintos más variantes especializadas:
- `conversation-engine/llm-single` — un solo LLM con contexto estático (precio, dirección, horario), sin guardrails. Origen: `openai_handler` (zero/gov/legacy), `deepseek_handler` (deepseek). Escenario: atención básica libre-creativa. Estado: verificado.
- `conversation-engine/sales-guided` — controlador de prompt con 3 modos (vender/captura/informar), detección de intención y fallback determinista (EchoDriver). Origen: `llm/driver.ts` (rig-funnel), `conversational_engine` (rigbot-2.5). Escenario: funnel de ventas. Estado: verificado (129 tests rig-funnel).
- `conversation-engine/rag-restricted` — router classifier (Haiku) → intent simple/complejo/fuera_dominio/humano → Haiku (TopK 10) o Sonnet (TopK 15) con prompt caching. Origen: `ChatOrchestrator` (rigbot-job), `Chat Orchestrator`/`Intent Classifier` (rigbot-isl), `chatProcessor` (gov). Escenario: corpus legal/gov hiperrestringido. Estado: verificado (344 tests job, PROD ChileCompra).
- `conversation-engine/graph-multiagent` — orquestación LangGraph, triaje en dos capas (Sonnet→Opus), cost-cap, soft-timeout. Origen: `orchestration` + `sensor_triage` (rigbot-tax). Escenario: agente de trámites/asesoría multi-paso. Estado: extraído (184 tests, piloto).
- `conversation-engine/socratic-tutor` — tutor socrático iterativo con RAG y detección de comprensión. Origen: `rigbot-tutor` (Rigbot-class). Escenario: evaluación educativa.
- `conversation-engine/persona-social` — orquestación con personalidad por character-file y rotación de API keys. Origen: `Agent Engine (runAgent)` (riona, Gemini). Escenario: community management. Estado: experimental (riesgo de ban IG).
- `conversation-engine/nl-to-command` — NL español → JSON de comandos (OPEN_APP, TYPE_TEXT, CLICK, CLARIFY). Origen: `SemanticEngine` (Rigbot-voice). Escenario: control por voz. Estado: experimental.

### rag — recuperación aumentada
Función homogénea con parámetros por escenario (namespaces, TopK, umbral):
- `rag/pinecone-retriever` — embed query + Pinecone TopK, retorna chunks con score. Origen: `VectorRetriever` (job), `RAG Retriever` (isl), `vectorService` (gov), `queryRAG` (class). Estado: verificado.
- `rag/circulares-first` — recuperación jerárquica (fuente primaria antes que ley sustantiva) con anti-alucinación y marcador "No verificado en corpus". Origen: `rag` toolset (tax). Escenario: corpus con precedencia normativa.
- `rag/rag-generate` — retrieve + generación contextual (Claude/OpenAI). Origen: `rag-query.queryLicitacion` (licit). Escenario: chat sobre documento.
- `rag/ingestion` — embeddings + upsert Pinecone + dedup de intenciones. Origen: `IngestionService` (job), `pinecone.upsertChunks`+`chunker.chunkText` (licit). Estado: verificado.

### doc-pipeline — ingesta y generación documental
- `doc-pipeline/chunker` — segmenta PDF/DOCX en chunks. Origen: `chunker` (licit).
- `doc-pipeline/ocr` — OCR de documentos (OCR.space). Origen: pipeline OCR (licit). Estado: extraído-sin-probar.
- `doc-pipeline/doc-generator` — genera documentos formales (guía, oferta técnica, carta). Origen: `postulacion-engine` (licit), `Generador de Planificaciones`/`Ítems de Evaluación` (class).
- `doc-pipeline/pdf-certificates` — certificados con folio correlativo y firma. Origen: `Certificados PDF` (class).
- `doc-pipeline/content-ingest` — scraping web/YouTube/PDF a contexto. Origen: `Training Modules` (riona). Estado: experimental.

### channel — canales de mensajería (varios, por medio)
- `channel/whatsapp-cloud` — Meta Cloud API, verificación webhook + HMAC-SHA256. Origen: `@rig-leads/wa` (rig-leads), webhook rigbot-2.5, rig-funnel. Estado: verificado.
- `channel/whatsapp-twilio` — WhatsApp vía Twilio. Origen: Notificaciones (class).
- `channel/telegram` — Telegram Bot API con escape HTML, chunking 4000 chars, fallback plano. Origen: `telegram.js` (licit, licitabot). Estado: verificado (PROD).
- `channel/instagram` — operaciones IG (post, like, comment, DM, scraping). Origen: `IgClient` (riona). Estado: experimental (API no oficial).
- `channel/gmail` — envío RFC2822 con OAuth Gmail. Origen: `GmailSender` (rig-agenda).
- `channel/api-rest` — endpoint chat REST/SSE. Origen: transversal (zero, isl, tax).

### widget — superficie embebible
- `widget/embed-core` — widget vanilla TS por script tag, theming por Firestore (secret colors). Origen: `rigbot-widget-core` (zero). Estado: verificado.
- `widget/embed-esbuild` — widget bundleado con esbuild para cualquier sitio. Origen: embed (rig-leads).
- `widget/playground` — simulador stateless de testeo sin credenciales. Origen: Simulator Playground (rig-funnel).

### booking — agenda (varios, por robustez)
- `booking/calendar-basic` — cliente Google Calendar OAuth por cliente, cálculo de slots, parser de fecha en español, escritura de eventos, cancelación. Origen: `calendar_client_provider` + `slot_availability_calculator` + `date_time_parser` + `calendar_writer` + `appointment_cancellation` (rigbot-2.5, deepseek, legacy). Estado: verificado (el más reusado del ecosistema).
- `booking/anti-double-lock` — disponibilidad DST-safe (huecos = horario − citas − anticipación − bloqueos) y reserva con lock anti-doble-reserva en 3 stores. Origen: `agenda/availability.ts` + `agenda/booking.ts` (rig-funnel). Estado: verificado (409 comprobado).
- `booking/standalone-service` — servicio de booking multi-tenant con OAuth dual Calendar+Gmail, refresh en serverless, notificación a CRM. Origen: `GoogleCalendarManager` + `GoogleOAuthRefresh` + `MemberTokensStore` (rig-agenda). Estado: verificado.
- `booking/token-manager` — refresh y almacenamiento OAuth2 centralizado. Origen: `token_manager` (2.5).

### leads — captura y calificación
- `leads/capture-statemachine` — máquina de captura de 7 estados + detectores deterministas es-CL (urgencia, wrong_number, out_of_area, RUT, opt-out STOP, purchaseIntent). Origen: `capture/machine.ts` + `capture/detectors.ts` (rig-funnel). Estado: verificado.
- `leads/capture-simple` — captura multi-paso (nombre→contacto→mensaje) + persistencia Firestore. Origen: `lead_manager` (zero, deepseek, 2.5, legacy). Estado: verificado.
- `leads/scoring` — scoring dual-path: Anthropic Sonnet + fallback heurístico determinista (nunca lanza). Origen: `@rig-leads/score` (rig-leads). Estado: verificado.
- `leads/empathy-tracker` — nivel de empatía por número. Origen: `empathy_tracker` (2.5).
- `leads/rigflow-emitter` — emisión HMAC de eventos de lead con outbox retry. Origen: `rigflow/emitter.ts` (funnel), `RigflowWebhookClient` (rig-agenda). Estado: verificado.

### safety — compliance y guardrails (crítico, gov/legal)
- `safety/pii-filter` — detección/sanitización de RUT, email, teléfono +56; nunca persiste el valor; audit_log. Origen: `PII Filter` (job, isl), `security_logger` (gov). Estado: verificado (PROD, Ley 19.628/21.719).
- `safety/iron-muzzle` — Bozal de Hierro: takeover humano zero-trust server-side; bloquea generación si `takeoverState=human`. Origen: `Bozal de Hierro` (job, isl), `Iron Muzzle` (gov). Estado: verificado.
- `safety/safe-fallback` — verifica similitud máxima RAG; si < 0.72 antepone "Respuesta No Oficial" + audit. Origen: `Safe Fallback` (job, isl). Estado: verificado (requirement contractual).
- `safety/domain-guardrail` — rechazo cortés de queries fuera de dominio. Origen: `Guardrail de Dominio` (isl, job).
- `safety/masking-reversible` — Ley 21.719: reemplazo de entidades por tokens reversibles, abort on fail. Origen: `masking` (tax). Estado: extraído (Fase 1).
- `safety/turnstile` — mitigación de bots Cloudflare Turnstile. Origen: `Turnstile Verifier` (isl).

### config — configuración por cliente (transversal)
- `config/client-config` — carga configuración efectiva por cliente/bot desde Firestore + defaults env, control de uso y ciclos mensuales. Origen: `config_manager` (toda la familia rigbot). Estado: verificado.
- `config/plan-limits` — cuotas por plan (trial/pro), reset mensual, incremento de quota. Origen: `plan-limits` (licit), quota (job, tax).
- `config/niches` — 28 nichos × plantillas de prompt dinamizables con selector. Origen: `tenant/niches.ts` (funnel).
- `config/rubros` — rubros predefinidos con límites de keywords y copy de upsell. Origen: `categorias.js` (licitabot).
- `config/prompt-template` — template de system prompt con placeholders. Origen: `defaultSystemPromptTemplate` (zero).
- `config/character` — personalidad por character-file JSON/TS. Origen: `Character System` (riona).

### session — memoria y persistencia de conversación
- `session/firestore-store` — sesiones/mensajes/takeoverState append-only en Firestore. Origen: `FirestoreSessionStore` (job), `Session Manager` (isl). Estado: verificado.
- `session/ttl-memory` — sesión WhatsApp con TTL 30min anti cold-start. Origen: memoria Firestore (2.5).
- `session/offline-queue` — cola offline IndexedDB + Service Worker + Background Sync. Origen: `Offline Queue Manager` (class).
- `session/conversation-log` — logging de conversaciones para auditoría/analítica. Origen: `rigbotLog` (zero), `Interaction Logger`/`unanswered_queue` (isl).
- `session/backup` — respaldo versionado para reconstrucción post-desastre. Origen: `backup-service` (gov).

### auth — autenticación y autorización
- `auth/firebase-admin` — init lazy de Firebase Admin (import en handlers, `ignoreUndefinedProperties`). Origen: `Firebase Admin Lazy Loader` (isl), `firebase-admin` (licit, legacy). Estado: verificado.
- `auth/whitelist-rbac` — whitelist de emails + custom claims + roles. Origen: `AdminAuthMiddleware` (job), `auth` (tax). Estado: verificado.
- `auth/role-matrix` — matriz granular de acceso (9 roles × 15 módulos), middleware + hook. Origen: `Control de Permisos por Rol` (class).
- `auth/user-context` — provider React con auth Firebase + roles + datos público/privado. Origen: `UserContext` (gov).
- `auth/nextauth-google` — NextAuth v5 con OAuth Google. Origen: rig-agenda.
- `auth/request-validator` — validación/sanitización de requests, extracción de sessionId/clientId, audit de prompt injection. Origen: `request_validator` (zero, deepseek, gov). Estado: verificado.

### payments — pagos y facturación
- `payments/mercadopago-recurring` — preapproval CLP recurrente, webhook HMAC, aplica tier/cap/paidUntil, idempotencia. Origen: `billing/mercadopago.ts` (funnel). Estado: verificado.
- `payments/mercadopago-oneoff` — link de pago único. Origen: MercadoPago (2.5, gov, legacy).
- `payments/promo` — validación y canje de códigos promo. Origen: `promo_manager` (2.5).

### notifications — notificaciones salientes
- `notifications/email-resend` — notificaciones por Resend. Origen: `lead_manager` email (2.5, legacy), Resend (job, isl).
- `notifications/multichannel` — alertas por FCM + WhatsApp ante eventos críticos. Origen: `Notificaciones Multicanal` (class).
- `notifications/telegram-digest` — resúmenes diarios y alertas por Telegram. Origen: `telegram.sendDailySummary` (licit).

### funnel — tope de embudo, atribución y campañas
- `funnel/meta-capi` — eventos de conversión a Meta CAPI (pixel). Origen: `meta_capi_tracker` (2.5), Meta CAPI (funnel). Estado: verificado.
- `funnel/daily-radar` — cron diario: fetch → filtro IA multi-capa (keywords→ruido→ranking→análisis). Origen: `analyzer.procesarLicitacionesUsuario` (licit). Estado: verificado (PROD).
- `funnel/subscription-cron` — suscripción + reporte diario + auto-pausa 403 + upsell. Origen: licitabot. Estado: verificado (PROD).
- `funnel/cold-recontact` — recontacto de leads fríos. Origen: cold-lead-recontact (2.5).

### voice — canal de voz (experimental, poblar al final)
- `voice/stt-whisper` — captura de audio + transcripción Whisper es con score de confianza. Origen: `VoiceEngine` (voice).
- `voice/tts` — síntesis TTS española. Origen: pyttsx3 (voice).
- `voice/vapi-agent` — agente de voz Vapi con orquestación regla 2-2-2 (T+2min/2h/24h). Origen: `@rig-leads/voice` (rig-leads). Estado: verificado.
- `voice/system-controller` — ejecución de acciones OS (AppleScript/UIA/xdotool). Origen: `SystemController` (voice). Estado: experimental.
- `voice/bridge-core` — orquestador listen→understand→execute. Origen: `BridgeCore` (voice).

### dashboard — panel administrativo
- `dashboard/lead-pipeline` — pipeline de leads con etapas y drag-drop. Origen: rig-funnel, rig-leads.
- `dashboard/admin-panel` — panel admin con takeover humano y gestión de KB. Origen: apps/panel (job, isl).
- `dashboard/academic` — módulos académicos multi-rol. Origen: Rigbot-class.

---

## 2. Escenarios

Un escenario es la unidad de venta ("bot de reservas para clínica"); el módulo es la unidad de fabricación. Cada escenario declara su set de módulos (siempre exactamente un `base`).

### 2.1 Escenarios ya cubiertos por los bots actuales (arquetipos deduplicados)

| Escenario | Origen | Set de módulos |
|---|---|---|
| Widget web con captura de leads | zero, deepseek | base/node-serverless + widget/embed-core + conversation-engine/llm-single + leads/capture-simple + config/client-config + session/conversation-log |
| Atención WhatsApp con agenda | rigbot-2.5, legacy | base/node-serverless + channel/whatsapp-cloud + conversation-engine/sales-guided + booking/calendar-basic + leads/capture-simple + session/ttl-memory + notifications/email-resend + payments/mercadopago-oneoff |
| Funnel Meta CTWA → WhatsApp | rig-funnel | base/next-app-router + channel/whatsapp-cloud + conversation-engine/sales-guided + leads/capture-statemachine + booking/anti-double-lock + funnel/meta-capi + payments/mercadopago-recurring + config/niches |
| Bot hiperrestringido sobre corpus legal | rigbot-job, isl, gov | base/next-app-router + widget/embed-core + conversation-engine/rag-restricted + rag/pinecone-retriever + safety/pii-filter + safety/iron-muzzle + safety/safe-fallback + safety/domain-guardrail + session/firestore-store + auth/whitelist-rbac + dashboard/admin-panel |
| Radar de licitaciones + RAG + postulación | rigbot-licit | base/node-serverless + funnel/daily-radar + rag/ingestion + rag/rag-generate + doc-pipeline/chunker + doc-pipeline/ocr + doc-pipeline/doc-generator + channel/telegram + config/plan-limits |
| Radar Telegram de suscripciones (funnel gratis) | licitabot | base/node-serverless + channel/telegram + funnel/subscription-cron + config/rubros + auth/firebase-admin |
| Asistente escolar multi-rol PWA | Rigbot-class | base/next-app-router + conversation-engine/socratic-tutor + rag/pinecone-retriever + auth/role-matrix + session/offline-queue + doc-pipeline/doc-generator + doc-pipeline/pdf-certificates + notifications/multichannel |
| Agente de trámites/asesoría multi-paso | rigbot-tax | base/python-fastapi + conversation-engine/graph-multiagent + rag/circulares-first + doc-pipeline (calculadora determinista) + safety/masking-reversible + auth/whitelist-rbac |
| CRM + campañas multi-canal con scoring | rig-leads | base/next-app-router + channel/whatsapp-cloud + leads/capture-statemachine + leads/scoring + voice/vapi-agent + notifications/email-resend + dashboard/lead-pipeline + auth/firebase-admin |
| Motor de booking standalone multi-tenant | rig-agenda | base/next-app-router + booking/standalone-service + channel/gmail + leads/rigflow-emitter + auth/nextauth-google + notifications/email-resend |
| Community manager social IA | riona | base/node-serverless + conversation-engine/persona-social + channel/instagram + config/character + doc-pipeline/content-ingest |
| Canal de voz / control por voz | Rigbot-voice | base/python-fastapi + voice/stt-whisper + voice/tts + conversation-engine/nl-to-command + voice/system-controller + voice/bridge-core |

### 2.2 Escenarios extrapolados (~20 nuevos, plausibles para el ecosistema)

Todos combinan módulos ya existentes; ninguno exige piezas nuevas.

1. **Reservas clínica dental (WhatsApp)** — base/next-app-router + channel/whatsapp-cloud + conversation-engine/sales-guided + booking/anti-double-lock + leads/capture-statemachine + config/client-config + notifications/email-resend.
2. **RAG normativo municipal** — base/next-app-router + widget/embed-core + conversation-engine/rag-restricted + rag/pinecone-retriever + safety/pii-filter + safety/safe-fallback + safety/domain-guardrail + session/firestore-store.
3. **Radar de licitaciones sectorial (nuevo rubro, Telegram)** — base/node-serverless + channel/telegram + funnel/subscription-cron + config/rubros.
4. **Captación inmobiliaria + agenda de visitas** — base/next-app-router + channel/whatsapp-cloud + leads/capture-statemachine + leads/scoring + booking/calendar-basic + dashboard/lead-pipeline.
5. **Restaurante: reservas + promos** — base/node-serverless + channel/whatsapp-cloud + conversation-engine/sales-guided + booking/anti-double-lock + payments/promo + leads/capture-simple.
6. **Postventa e-commerce / seguimiento de pedidos** — base/node-serverless + widget/embed-core + conversation-engine/sales-guided + config/client-config + session/ttl-memory + notifications/email-resend.
7. **RAG de RRHH interno (reglamento/beneficios)** — base/next-app-router + widget/embed-core + conversation-engine/rag-restricted + rag/pinecone-retriever + safety/pii-filter + auth/whitelist-rbac.
8. **Bot de cobranza y recordatorios** — base/node-serverless + channel/whatsapp-cloud + notifications/multichannel + config/plan-limits + payments/mercadopago-recurring.
9. **Tutor por asignatura (venta directa a colegio)** — base/next-app-router + conversation-engine/socratic-tutor + rag/pinecone-retriever + auth/role-matrix + dashboard/academic.
10. **Recepción telefónica PyME por voz** — base/python-fastapi + voice/vapi-agent + leads/capture-simple + booking/calendar-basic + notifications/email-resend.
11. **Agenda + triage no clínico (salud)** — base/next-app-router + channel/whatsapp-cloud + conversation-engine/sales-guided + booking/anti-double-lock + safety/domain-guardrail + safety/pii-filter.
12. **Bot laboral ciudadano (clon job para otra institución)** — base/next-app-router + widget/embed-core + conversation-engine/rag-restricted + rag/pinecone-retriever + safety/* (pii, iron-muzzle, safe-fallback, guardrail) + session/firestore-store + dashboard/admin-panel + safety/turnstile.
13. **Asesor tributario PyME (tax-light)** — base/python-fastapi + conversation-engine/graph-multiagent + rag/circulares-first + safety/masking-reversible + auth/whitelist-rbac.
14. **Captación multi-canal full (widget + WA + voz + scoring)** — base/next-app-router + widget/embed-esbuild + channel/whatsapp-cloud + leads/scoring + voice/vapi-agent + dashboard/lead-pipeline.
15. **Community manager de marca (Instagram)** — base/node-serverless + conversation-engine/persona-social + channel/instagram + config/character + doc-pipeline/content-ingest.
16. **Soporte técnico N1 con base de conocimiento** — base/next-app-router + widget/embed-core + conversation-engine/rag-restricted + rag/pinecone-retriever + safety/domain-guardrail + session/firestore-store.
17. **Agenda SaaS standalone multi-tenant** — base/next-app-router + booking/standalone-service + auth/nextauth-google + notifications/email-resend + leads/rigflow-emitter.
18. **Trámites gubernamentales paso-a-paso** — base/python-fastapi + conversation-engine/graph-multiagent + rag/pinecone-retriever + safety/pii-filter + safety/iron-muzzle + session/firestore-store + widget/embed-core.
19. **Funnel Meta → WhatsApp para gimnasios** — base/next-app-router + funnel/meta-capi + channel/whatsapp-cloud + leads/capture-statemachine + booking/anti-double-lock + payments/mercadopago-recurring.
20. **Emisión de certificados/documentos on-demand** — base/next-app-router + doc-pipeline/pdf-certificates + doc-pipeline/doc-generator + auth/role-matrix + dashboard/admin-panel.
21. **Conserjería de edificio/comunidad** — base/node-serverless + channel/whatsapp-cloud + conversation-engine/sales-guided + booking/calendar-basic (reserva de amenities) + notifications/multichannel + config/client-config.

---

## 3. catalog.json — esquema

`catalog.json` es el índice machine-readable que `assemble.mjs` y `request.mjs` leen. Hoy el ensamblador solo necesita `name` + `path` por módulo (hace lookup por nombre y luego lee el `module.manifest.json` real). El manifest sigue siendo la **fuente de verdad**; el catálogo es un índice denormalizado para descubrimiento rápido y para el menú de `request.mjs`.

```jsonc
{
  "$schema": "docs/catalog.schema.json",
  "version": "1.0.0",
  "modules": [
    {
      "name": "booking/anti-double-lock",
      "function": "booking",
      "path": "modules/booking/anti-double-lock",
      "origin": { "repo": "rig-funnel", "paths": ["src/lib/agenda/availability.ts", "src/lib/agenda/booking.ts"] },
      "runtime": "nextjs",
      "env": ["TIMEZONE_IANA"],
      "provides": ["booking.availability", "booking.reserve"],
      "requires": ["config.get", "session.append"],
      "compatible_with": ["channel/whatsapp-cloud", "leads/capture-statemachine"],
      "scenario_fit": ["agenda con lock anti-doble-reserva DST-safe"],
      "status": "verificado"
    }
  ]
}
```

Reglas:
- Todos los campos del catálogo son proyección de campos existentes en `module.manifest.json`. El `name` del catálogo debe coincidir con `manifest.name`.
- Integridad: `catalog.json` se **regenera** desde los manifests con `constructor/gen-catalog.mjs` — nunca se edita a mano (evita divergencia).
- `env` en catálogo lleva solo keys; el detalle `{key, required, description}` vive en el manifest.
- **inputs/outputs** → `requires` / `provides`: los mismos tokens de interfaz que valida el ensamblador (paso 3 de assemble).

---

## 4. Constructor — contrato `assemble(spec) → bot`

### 4.1 Contrato determinista (implementado en `constructor/assemble.mjs`)

Superficie: `assemble(spec, {out, extraSlots}) → bot`. Mismo spec ⇒ mismo bot. Sin LLM. Pasos:

1. Carga `spec` + `catalog.json`; indexa módulos por `name`.
2. Resuelve `spec.modules` (strings o `{name, config}`) contra el catálogo y lee cada `module.manifest.json`.
3. Exige **exactamente un** módulo con `function: "base"` (raíz).
4. Valida compatibilidad: `⋃ requires ⊆ ⋃ provides` sobre todos los módulos del spec; falla listando faltantes.
5. Valida slots requeridos (`manifest.slots[key].required`) contra `spec.slots ∪ extraSlots`.
6. Copia `base/src` a la raíz; monta cada otro módulo en `manifest.mount` (o `modules/<name>`).
7. Mergea `deps` en `package.json` (gana la base ante conflicto de versión, con warning).
8. Emite `bot.config.json`, `.env.schema` (deduplicado desde `manifest.env`), `BUILD_REPORT.md` (con gotchas heredados).

Shape del spec (contrato de entrada):
```jsonc
{
  "scenario": "reservas-dental",
  "description": "Bot de reservas para clínica dental con WhatsApp",
  "slots": { "bot_id": "...", "brand_name": "..." },
  "modules": [
    "base/next-app-router",
    "channel/whatsapp-cloud",
    { "name": "booking/anti-double-lock", "config": { "slot_minutes": 30 } }
  ]
}
```

### 4.2 Superficie LLM (Haiku) — `constructor/request.mjs`

Limitada estrictamente a: (capa 0) match determinista exacto por `id` sin LLM; (capa Haiku) clasificar el requerimiento contra el **menú de escenarios** + slot-filling con `output_config` json_schema. El LLM no escribe código ni decide wiring. El ensamblado siempre pasa por `assemble.mjs`.

### 4.3 Ajustes aplicados / pendientes

1. ✅ `function: "base"`, `config` y `session` agregados al vocabulario del manifest y del schema.
2. ✅ `docs/module-manifest.schema.json` creado.
3. ⏳ Poblar `catalog.json` (regenerable con `gen-catalog.mjs`) y `scenarios/` (los ensamblables hoy en la raíz; los que esperan módulos, en `scenarios/_pending/`).
4. ⏳ Slot-filling en dos fases en `request.mjs`: Haiku elige escenario primero; luego json_schema dinámico desde los slots requeridos del escenario.
5. Convención de tokens de interfaz (`provides`/`requires`): minúsculas con punto, verbo al final — `config.get`, `session.store`, `chat.reply`, `rag.retrieve`, `booking.slots`, `booking.reserve`, `leads.capture`, `leads.score`, `channel.whatsapp`, `channel.telegram`, `widget.embed`, `firebase.admin`, `http.api`, `safety.pii`. El mapa canónico vive en el catálogo; los módulos nuevos deben reutilizar tokens existentes antes de acuñar nuevos.
6. Los módulos `base` fijan versiones exactas de deps (no `latest`) para merge determinista.

---

## 5. Orden de poblamiento (qué familias profundizar primero)

Criterio: repos en PROD y probados antes que experimentales; funciones más reutilizadas y de mayor valor de venta primero.

**Ola 1 — poblar en profundidad ya (PROD, muy reusadas):**
- `base/next-app-router` y `base/node-serverless` (sin base no se ensambla nada).
- `booking/*` (calendar-basic, anti-double-lock, standalone-service) — la función más repetida del ecosistema.
- `leads/*` (capture-statemachine, capture-simple, scoring).
- `safety/*` (pii-filter, iron-muzzle, safe-fallback, domain-guardrail) — PROD contractual (job 344 tests, ChileCompra); requisito legal Ley 19.628/21.719/21.663.
- `conversation-engine/rag-restricted` y `conversation-engine/sales-guided` — los dos tiers más vendidos.
- `config/client-config`, `session/firestore-store`, `auth/firebase-admin` — plomería que todo bot necesita.

**Ola 2 — poblar tras la ola 1:**
- `rag/*` (pinecone-retriever, ingestion) + `channel/whatsapp-cloud`, `channel/telegram` + `widget/embed-core`.
- `funnel/*`, `payments/mercadopago-recurring`, `notifications/*`, `dashboard/*`.
- `conversation-engine/graph-multiagent` + `rag/circulares-first` + `safety/masking-reversible` (tax: alto valor, mayor esfuerzo de limpieza white-label).

**Ola 3 — diferir (experimental / riesgo / nicho):**
- `voice/*` (Rigbot-voice: Fase 1 solo Intel macOS).
- `conversation-engine/persona-social` + `channel/instagram` (riona: API IG no oficial, riesgo de ban).
- `base/python-fastapi` como esqueleto general (necesario solo para tax/voice).
- `doc-pipeline/content-ingest`, `doc-pipeline/ocr` (extraídos sin probar).

Nota de deuda a evitar al extraer: `legacy-sweep` aporta módulos canónicos (`calendar_client_provider`, `date_time_parser`, etc.) pero arrastra credenciales horneadas y `serviceAccountKey.json` en repo; usarlo solo como referencia de forma, extrayendo la versión limpia desde rigbot-2.5 o rig-agenda.
