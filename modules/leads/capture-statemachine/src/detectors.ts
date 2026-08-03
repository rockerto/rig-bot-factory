/**
 * Detectores deterministas (léxico barato, sin LLM). Español chileno.
 * Cada detector devuelve DetectorResult; el caller los traduce a señales
 * propias (lead.wrong_number, lead.out_of_area) o a ajustes de conducta
 * (urgency → cerrar rápido).
 */
import type { DetectorResult } from './types';

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

const URGENCY_PATTERNS = [
  /\burgente\b/,
  /\blo antes posible\b/,
  /\bahora ya\b/,
  /\bpara hoy\b/,
  /\bapurad[oa]\b/,
  /\btengo prisa\b/,
  /\bcuanto antes\b/,
  /\baltiro\b/,
];

const WRONG_NUMBER_PATTERNS = [
  /\bnumero equivocado\b/,
  /\bse equivoco de numero\b/,
  /\bno soy (el|ella|esa persona|quien buscas?)\b/,
  /\bno me llamo\b/,
  /\beste numero ya no (es|pertenece)\b/,
  /\bnumero nuevo, no conozco\b/,
  /\bno conozco a\b/,
];

const OUT_OF_AREA_PATTERNS = [
  /\bme mude\b/,
  /\bya no vivo (en|aca|aqui)\b/,
  /\bestoy viviendo en otra (ciudad|region|comuna)\b/,
  /\bme fui a vivir\b/,
  /\bme cambie de ciudad\b/,
  /\bahora vivo en\b/,
];

function firstMatch(text: string, patterns: RegExp[]): string | null {
  for (const p of patterns) {
    const m = text.match(p);
    if (m) return m[0];
  }
  return null;
}

export function detectUrgency(text: string): DetectorResult {
  const value = firstMatch(norm(text), URGENCY_PATTERNS);
  return { kind: 'urgency', matched: value !== null, value };
}

export function detectWrongNumber(text: string): DetectorResult {
  const value = firstMatch(norm(text), WRONG_NUMBER_PATTERNS);
  return { kind: 'wrong_number', matched: value !== null, value };
}

export function detectOutOfArea(text: string): DetectorResult {
  const value = firstMatch(norm(text), OUT_OF_AREA_PATTERNS);
  return { kind: 'out_of_area', matched: value !== null, value };
}

/**
 * Extrae un RUT chileno válido (con dígito verificador correcto) sin
 * confundirlo con un teléfono: exige puntuación/guión o largo 7-8 dígitos
 * + DV, y descarta secuencias que parezcan fono (9 dígitos seguidos, o
 * prefijo 56/+56).
 */
export function extractRut(text: string): DetectorResult {
  const candidates = text.match(/\b\d{1,2}(?:\.?\d{3}){2}-?[\dkK]\b/g) ?? [];
  for (const raw of candidates) {
    const clean = raw.replace(/[.\-]/g, '');
    const body = clean.slice(0, -1);
    const dv = clean.slice(-1).toLowerCase();
    if (body.length < 7 || body.length > 8) continue;
    // Un fono chileno pelado ("989206517") también tiene 9 dígitos: si el
    // candidato vino SIN puntos ni guión y empieza con 9 o 56, es fono.
    if (!/[.\-]/.test(raw) && /^(9|56)/.test(clean)) continue;
    if (computeDv(body) === dv) {
      return { kind: 'rut', matched: true, value: `${body}-${dv}` };
    }
  }
  return { kind: 'rut', matched: false, value: null };
}

function computeDv(body: string): string {
  let sum = 0;
  let mul = 2;
  for (let i = body.length - 1; i >= 0; i--) {
    sum += parseInt(body[i], 10) * mul;
    mul = mul === 7 ? 2 : mul + 1;
  }
  const rest = 11 - (sum % 11);
  if (rest === 11) return '0';
  if (rest === 10) return 'k';
  return String(rest);
}

/** "no" a la oferta de captura — para no acosar. */
export function detectDecline(text: string): boolean {
  const t = norm(text).trim();
  return (
    /^(no|nop|no gracias|no por ahora|ahora no|despues|mas tarde|no quiero)\b/.test(t) ||
    /\bno me interesa\b/.test(t)
  );
}

/** "sí" afirmativo (oferta de captura / consentimiento). */
export function detectAffirmative(text: string): boolean {
  const t = norm(text).trim();
  return /^(si|sip|ya|dale|ok|okey|bueno|claro|obvio|por supuesto|de acuerdo|acepto|me interesa|quiero)\b/.test(t);
}

/**
 * Opt-out duro (STOP): jamás volver a escribirle. Sin esto Meta degrada la
 * calidad del número (reportes de spam) — lección rigbot-2.5.
 */
export function detectOptOut(text: string): boolean {
  const t = norm(text).trim();
  return (
    /^(stop|basta|salir|baja|cancelar suscripcion)\b/.test(t) ||
    /\bno me (escriban|contacten|molesten) mas\b/.test(t) ||
    /\bdejen de (escribir|molestar|mandar mensajes)\b/.test(t) ||
    /\bdenme de baja\b/.test(t) ||
    /\bno quiero (mas mensajes|que me escriban)\b/.test(t)
  );
}

/**
 * Intención de compra explícita en cualquier parte de la frase — reabre la
 * captura tras un "no" previo ("ya, dale, quiero cotizar"). Lección
 * rigbot-2.5: el declined permanente pierde leads reales.
 */
export function detectPurchaseIntent(text: string): boolean {
  const t = norm(text);
  return /\b(quiero (cotizar|comprar|reservar|agendar|una cotizacion|el dato)|cotiza(me|r)|me interesa|dame (el|un) precio|hagamoslo|ya, dale|lo quiero)\b/.test(t);
}
