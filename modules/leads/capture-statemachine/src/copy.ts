/**
 * Copys de captura, parametrizables por bot/marca. Defaults neutros (sin
 * nombre de negocio hardcodeado) — el caller puede pasar `Partial<CaptureCopy>`
 * para sobreescribir tono/redacción sin tocar la máquina de estados.
 * Placeholders soportados: {business}, {goal}, {name}.
 */
export interface CaptureCopy {
  /** Oferta inicial de captura. */
  offer: string;
  /** Confirmación al declinar la oferta. */
  declined: string;
  /** Pide el nombre tras aceptar. */
  askName: string;
  /** Nombre inválido/vacío — reintenta. */
  nameRetry: string;
  /** Pide contacto (WhatsApp o email) — recibe {name}. */
  contactPrompt: string;
  /** Consentimiento aceptado — antes de pedir el mensaje. */
  consentAccepted: string;
  /** Consentimiento rechazado — igual sigue la captura (no aborta). */
  consentDeclined: string;
  /** Cierre tras guardar el lead — recibe {name}, {business}. */
  done: string;
  /** Reabre la captura tras un "declined" cuando detecta intención de compra. */
  purchaseIntentReopen: string;
}

export const DEFAULT_CAPTURE_COPY: CaptureCopy = {
  offer: '¿Quieres que {business} te contacte para {goal}? Solo necesito tu nombre y un dato de contacto. (responde SÍ y lo vemos altiro)',
  declined: 'Sin problema. Si más adelante te interesa, me avisas por acá. ¿Te puedo ayudar en algo más?',
  askName: '¡Perfecto! ¿Cuál es tu nombre?',
  nameRetry: '¿Me repites tu nombre, por favor?',
  contactPrompt: 'Gracias, {name}. ¿Te contactamos a este mismo WhatsApp o prefieres que te escribamos a un correo?',
  consentAccepted: 'Listo, quedaste inscrito. Último paso: cuéntame en una frase qué necesitas, para que el equipo llegue preparado.',
  consentDeclined: 'Perfecto, solo te contactaremos por esta consulta. Cuéntame en una frase qué necesitas, para que el equipo llegue preparado.',
  done: '¡Gracias, {name}! Ya le pasé tus datos al equipo de {business} — te contactan a la brevedad.',
  purchaseIntentReopen: '¡Perfecto! Retomemos: ¿cuál es tu nombre?',
};

export function interpolate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (match, key) => vars[key] ?? match);
}
