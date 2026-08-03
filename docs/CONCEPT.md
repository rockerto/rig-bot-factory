# RIG Bot Factory · Concepto

## Qué es

Una fábrica de chatbots en serie. La entrada es un requerimiento ("necesito un chatbot con tales características"); la salida es un bot terminado y listo para usar. No se fabrica desde cero: se ensambla desde un catálogo de módulos white-label extraídos de los chatbots reales del ecosistema RIG, todos compatibles entre sí.

## De dónde salen las piezas

El ecosistema RIG ya produjo 15+ chatbots en producción o piloto. Cada uno resolvió un escenario distinto y dejó piezas probadas:

| Linaje | Escenario que resolvió | Piezas que aporta |
|---|---|---|
| rigbot-2.5 | Atención por WhatsApp con agenda | WhatsApp Cloud API, Google Calendar, date parsing con tabla, panel cliente |
| rigbot-deepseek / 1.0 | Widget web con captura de leads | chat_modules: calendar_client_provider, date_time_parser, lead_manager, config_manager, handler LLM intercambiable |
| rigbot-zero | Widget minimal embebible | widget core + theming por Firestore (secret colors), embed por script tag |
| Rigbot-class | Asistente escolar multi-rol PWA | roles (9), RAG Pinecone, offline-first, notificaciones Twilio |
| Rigbot-licit | Radar + RAG documental + motor de postulación | OCDS client, pipeline OCR, doc-processor, chat sobre corpus |
| rigbot-gov / job / isl | Bot hiperrestringido sobre corpus legal | safe_fallback (umbral 0.72), cost-cap, RAG restringido, demo whitelist, Turnstile |
| rig-funnel | Funnel Meta CTWA → WhatsApp | bot light, dispatcher de leads byte-compatible |
| rigbot-tax (Tüng) | Agente de trámites multi-paso | LangGraph, SSE soft-timeout, cost-cap Firestore |
| rig-leads (Rigflow) | CRM + campañas | scoring, campañas WA, widget, voz Vapi |
| rig-agenda | Motor de booking standalone | slots, OAuth dual Calendar+Gmail, notificación de reservas |
| licitabot | Bot Telegram de suscripciones | Telegram webhook, subscribers Firestore, cron diario |
| Rigbot-voice | Canal de voz | STT/TTS pipeline |

## El principio de diseño: módulo white-label

Cada módulo cumple dos condiciones simultáneas:

1. **Suficientemente completo para usarse**: es código real, extraído de un bot que funcionó, no un stub.
2. **Suficientemente limpio para cualquier función**: cero branding, cero credenciales, cero `project_id` horneado, cero acoples al escenario de origen. Todo lo específico entra por configuración (slots del manifest).

Es deseable que varios módulos cumplan la misma función para escenarios distintos (p. ej. tres motores de conversación: libre-creativo, guiado, hiperrestringido). El catálogo no los colapsa: los distingue por escenario.

## Anatomía de un módulo

```
modules/<funcion>/<nombre>/
  module.manifest.json   ← contrato: función, slots, env, inputs/outputs, compatibilidades
  src/                   ← código funcional
  README.md              ← origen, escenarios donde calza, gotchas heredados
```

El manifest es obligatorio: si un módulo no se puede describir en manifest (deps, env, interfaces), no está listo para el catálogo.

## El constructor maestro

```
requerimiento (lenguaje natural)
        │
        ▼
  [capa LLM mínima — nivel Haiku]
  mapea NL → escenario del catálogo + slot-filling
        │
        ▼
  [assembler determinista — código puro]
  valida spec → resuelve módulos → verifica compatibilidades
  → copia/conecta piezas → inyecta config → emite bot
        │
        ▼
  bot funcionando (repo listo para deploy)
```

Regla dura: el LLM **solo** clasifica el requerimiento contra el menú de escenarios y llena slots. Todo el wiring, la validación y el ensamblado son deterministas — el mismo spec produce siempre el mismo bot.

## Escenarios

`scenarios/` contiene los specs: los escenarios que los bots actuales ya cubren + ~20 extrapolados. Cada spec declara qué módulos lo arman y con qué configuración. Un escenario es la unidad de venta ("bot de reservas para clínica", "bot RAG normativo para municipio"); el módulo es la unidad de fabricación.

## La visión final: llamada remota → bot terminado

La modalidad de entrega queda deliberadamente abierta. El assembler expone una interfaz limpia:

```
assemble(spec) → bot
```

El transporte es un adaptador posterior: puede ser HTTP (`POST /assemble` en una máquina remota), CLI, o una cola. Cualquier persona hace una llamada con su requerimiento y recibe como respuesta un chatbot terminado — un repo deployable o una URL ya viva. Nada en el diseño del núcleo depende de esa decisión.

## Qué NO es esto

- No es un framework nuevo: es el código que ya funciona, ordenado y desacoplado.
- No es un generador de código por LLM: el LLM no escribe código, elige piezas.
- No reemplaza a los bots existentes en producción: ellos siguen; la fábrica sirve para los próximos.
