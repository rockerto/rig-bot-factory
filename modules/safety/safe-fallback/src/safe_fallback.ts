export interface SafeFallbackInput {
  similarityMax: number;
  chunksReturned?: number;
}

export interface SafeFallbackDecision {
  applied: boolean;
  threshold: number;
  similarityMax: number;
  prefixToApply?: string;
}

export type SafeFallbackEvent = {
  type: 'safe_fallback_triggered';
  similarityMax: number;
  threshold: number;
  chunksReturned?: number;
  sessionId?: string;
};

export type SafeFallbackEventHandler = (event: SafeFallbackEvent) => void | Promise<void>;

/** Umbral por defecto de similitud RAG bajo el cual la respuesta se marca como no oficial. Parametrizable por llamada. */
export const DEFAULT_SAFE_FALLBACK_THRESHOLD = 0.72;

/** Marcador antepuesto por defecto. Parametrizable — no lleva nombre de institución/marca. */
export const DEFAULT_SAFE_FALLBACK_PREFIX =
  '*Respuesta No Oficial* — esta información no pudo ser contrastada con nuestra base de conocimiento oficial. Te recomendamos verificarla con una fuente oficial.\n\n';

/**
 * Safe Fallback: cuando el RAG no encuentra evidencia suficiente (similitud
 * máxima bajo el umbral), antepone una nota de "Respuesta No Oficial" para
 * evitar que el usuario tome la respuesta del bot como posición oficial.
 */
export async function evaluateSafeFallback(
  rag: SafeFallbackInput,
  opts: {
    threshold?: number;
    prefixToApply?: string;
    sessionId?: string;
    onEvent?: SafeFallbackEventHandler;
  } = {},
): Promise<SafeFallbackDecision> {
  const threshold = opts.threshold ?? DEFAULT_SAFE_FALLBACK_THRESHOLD;
  const prefixToApply = opts.prefixToApply ?? DEFAULT_SAFE_FALLBACK_PREFIX;
  const similarityMax = rag.similarityMax;

  if (similarityMax < threshold) {
    await opts.onEvent?.({
      type: 'safe_fallback_triggered',
      similarityMax,
      threshold,
      chunksReturned: rag.chunksReturned,
      sessionId: opts.sessionId,
    });
    return {
      applied: true,
      threshold,
      similarityMax,
      prefixToApply,
    };
  }

  return { applied: false, threshold, similarityMax };
}

/** Aplica el prefix al texto generado si corresponde. */
export function applySafeFallbackPrefix(
  generatedText: string,
  decision: SafeFallbackDecision,
): string {
  if (decision.applied && decision.prefixToApply) {
    return `${decision.prefixToApply}${generatedText}`;
  }
  return generatedText;
}
