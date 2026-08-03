/**
 * Clasificación de intención de la query, producida por el clasificador
 * LLM del caller (ej. tool_choice forzado con Haiku). Este módulo no
 * clasifica — solo decide qué hacer con el resultado de la clasificación.
 */
export interface DomainClassification {
  isOffTopic: boolean;
  confidence?: number; // 0-1
  complexity?: number; // 0-10
}

export interface GuardrailResult {
  allowed: boolean;
  rejectionMessage?: string;
}

export type GuardrailEvent = {
  type: 'guardrail_rejected';
  confidence?: number;
  complexity?: number;
  sessionId?: string;
};

export type GuardrailEventHandler = (event: GuardrailEvent) => void | Promise<void>;

/** Mensaje de rechazo default. Parametrizable — no lleva nombre de institución/marca ni URL de terceros. */
export const DEFAULT_GUARDRAIL_REJECTION =
  'Solo puedo ayudarte con consultas relacionadas a este servicio. Para otras consultas, te recomiendo contactar directamente al equipo.';

/**
 * Guardrail de dominio: rechaza consultas fuera del dominio del bot.
 * Se basa en la clasificación de intención que hace el LLM del caller.
 */
export async function applyGuardrail(
  classification: DomainClassification,
  opts: {
    rejectionMessage?: string;
    sessionId?: string;
    onEvent?: GuardrailEventHandler;
  } = {},
): Promise<GuardrailResult> {
  if (classification.isOffTopic) {
    await opts.onEvent?.({
      type: 'guardrail_rejected',
      confidence: classification.confidence,
      complexity: classification.complexity,
      sessionId: opts.sessionId,
    });
    return {
      allowed: false,
      rejectionMessage: opts.rejectionMessage ?? DEFAULT_GUARDRAIL_REJECTION,
    };
  }

  return { allowed: true };
}

/**
 * Palabras clave determinísticas que sugieren una query fuera de dominio genérico
 * (ocio, entretenimiento, temas no relacionados a un servicio de negocio/institución).
 * Se usan como heurística previa al LLM, o como fallback/tests. El caller puede pasar
 * su propia lista de indicadores específicos del dominio del bot.
 */
export const OFF_TOPIC_INDICATORS = [
  'receta',
  'cocina',
  'futbol',
  'fútbol',
  'politica',
  'política',
  'elecciones',
  'deporte',
  'pelicula',
  'película',
  'musica',
  'música',
  'videojuego',
  'bitcoin',
  'criptomoneda',
];

/**
 * Heurística rápida previa al LLM. NO reemplaza al clasificador,
 * pero marca casos obvios antes de gastar tokens.
 */
export function quickOffTopicHint(text: string, indicators: string[] = OFF_TOPIC_INDICATORS): boolean {
  const lower = text.toLowerCase();
  return indicators.some((w) => lower.includes(w));
}
