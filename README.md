# RIG Bot Factory

A deterministic assembler that composes production chatbots from a catalog of white-label modules extracted from real deployed bots.

After building seven vertical chatbots — healthcare, education, government, employment, public procurement, automotive, tax — roughly 70% of each one was the same: webhook handling, conversational engine, guardrails, cost control, persistence. Forking and adapting worked until it didn't: each fork inherited the previous one's residue. This is the extraction of that shared 70% into versioned, composable modules.

## How it works

```
natural language request
        │
        ▼
  compose.mjs ──── LLM (Haiku) ────►  structured spec
        │          semantic judgment only
        ▼
  assemble.mjs ─── 100% deterministic
        │
        ├─ validate spec
        ├─ resolve module manifests
        ├─ check dependency graph
        └─ emit wiring.generated.ts
        │
        ▼
    assembled bot
```

The LLM only picks pieces off a menu. Everything downstream — validation, manifest resolution, dependency checking, code generation — is deterministic code. The same spec always produces the same bot.

That split is deliberate: semantic judgment goes to the model, transformation goes to code.

## Quick start

```bash
# assemble a bot from a catalog scenario
node constructor/assemble.mjs --scenario scenarios/<scenario>.json --out ~/bots/my-bot

# or from a natural-language requirement
node constructor/request.mjs "I need a booking bot for a dental clinic with WhatsApp"
```

## Module catalog

27 modules across functional areas. Each ships with a mandatory `module.manifest.json` declaring its interface, dependencies and configuration surface.

The safety modules are the ones worth looking at:

| Module | What it does |
|---|---|
| `safety/safe-fallback` | Confidence threshold below which the bot escalates to a human instead of answering. Default 0.72, tunable per deployment — one labor-safety vertical runs it at 0.6, because there a missed escalation costs more than a false one. |
| `safety/cost-cap` | Per-day / per-tenant / per-user / per-session LLM spend caps, enforced through a Firestore transaction so the limit holds under concurrency. A non-atomic counter overshoots. |
| `safety/rate-limit` | Request throttling per tenant. |
| `safety/pii-filter` | Strips personally identifiable information before it reaches the model. |

Other areas: `rag/` (Pinecone retriever with per-tenant namespaces), `channels/` (WhatsApp Cloud API, Telegram, embeddable widget), `auth/`, `calendar/` (booking with double-booking prevention), `persistence/`.

## Repository layout

| Path | Contents |
|---|---|
| `constructor/` | `assemble.mjs` — the deterministic core — and `compose.mjs` |
| `modules/` | `modules/<area>/<name>/`, each with a `module.manifest.json` |
| `scenarios/` | One JSON spec per predefined scenario |
| `examples/` | Bots produced by the assembler, committed as build output |
| `catalog.json` | Machine-readable module index |
| `docs/CONCEPT.md` | Design rationale |
| `docs/TAXONOMY.md` | Module and scenario taxonomy |

## Testing

```bash
npm test    # node:test against the Firestore emulator
```

Coverage is focused where a bug costs money or leaks data: the assembler's dependency resolution, and the cost-cap transaction under concurrent writes.

## Status

Internal tool, actively used to build bots. It does not deploy anything — assembly and deployment are deliberately separate steps, so that going live stays a human decision.

## License

MIT — see [LICENSE](LICENSE).
