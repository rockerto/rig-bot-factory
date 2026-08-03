export type PiiKind = 'rut' | 'email' | 'phone';

export interface PiiMatch {
  kind: PiiKind;
  original: string; // Solo para logs internos del caller, nunca persistir
  placeholder: string;
  position: number;
}

export interface PiiSanitizeResult {
  sanitized: string; // Texto con placeholders
  matches: PiiMatch[];
  hasDetections: boolean;
}

export const PII_PLACEHOLDERS = {
  rut: '[RUT_REMOVIDO]',
  email: '[EMAIL_REMOVIDO]',
  phone: '[TELEFONO_REMOVIDO]',
} as const;

// RUT chileno — cubre las variantes comunes:
// - 12.345.678-9 (con puntos y guión)
// - 12345678-9 (sin puntos)
// - 12.345.678-k / 12.345.678-K (dígito verificador k)
// - 1.234.567-8 (7 dígitos)
// Lookbehind/lookahead evitan confundir con fechas (2026-04-22) o números encadenados.
const RUT_REGEX = /(?<![\d.-])(\d{1,2}(?:\.\d{3}){2}-[\dkK]|\d{7,8}-[\dkK])(?![\d-])/g;

// Email RFC 5322 simplificado pero robusto
const EMAIL_REGEX = /(?<![\w.-])[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(?![\w.-])/g;

// Teléfono chileno:
// - +56 9 xxxx xxxx (móvil con prefijo internacional)
// - +56 2 xxxx xxxx (fijo Santiago, 4+4 dígitos)
// - 9 xxxx xxxx (móvil local, 4+4 dígitos)
// - Variantes con espacios, guiones o puntos.
// Lookbehind evita números precedidos de $ (montos) o dígitos (continuidad).
// Lookahead evita números seguidos por un dígito más (pasaría a ser 13 dígitos).
const PHONE_REGEX =
  /(?<![\d$])(?:\+?56[\s.-]?)?(?:9|2|3[2-5]|4[1-5]|5[1-8]|6[1-8]|7[1-5])[\s.-]?\d{3,4}[\s.-]?\d{4}(?!\d)/g;

function makeMatches(text: string, regex: RegExp, kind: PiiKind, placeholder: string): PiiMatch[] {
  regex.lastIndex = 0;
  const matches: PiiMatch[] = [];
  for (const m of text.matchAll(regex)) {
    matches.push({
      kind,
      original: m[0],
      placeholder,
      position: m.index ?? 0,
    });
  }
  return matches;
}

export function sanitizePii(input: string): PiiSanitizeResult {
  const matches: PiiMatch[] = [];

  // Capturamos matches sobre el texto original (posiciones fieles al input).
  matches.push(...makeMatches(input, RUT_REGEX, 'rut', PII_PLACEHOLDERS.rut));
  matches.push(...makeMatches(input, EMAIL_REGEX, 'email', PII_PLACEHOLDERS.email));
  matches.push(...makeMatches(input, PHONE_REGEX, 'phone', PII_PLACEHOLDERS.phone));

  // Sustituimos en orden RUT → email → phone. El placeholder no es capturable por los
  // regex siguientes, así no se sanitizan dos veces.
  let sanitized = input;
  sanitized = sanitized.replace(RUT_REGEX, PII_PLACEHOLDERS.rut);
  sanitized = sanitized.replace(EMAIL_REGEX, PII_PLACEHOLDERS.email);
  sanitized = sanitized.replace(PHONE_REGEX, PII_PLACEHOLDERS.phone);

  return {
    sanitized,
    matches,
    hasDetections: matches.length > 0,
  };
}

export function containsPii(input: string): boolean {
  RUT_REGEX.lastIndex = 0;
  EMAIL_REGEX.lastIndex = 0;
  PHONE_REGEX.lastIndex = 0;
  const hit = RUT_REGEX.test(input) || EMAIL_REGEX.test(input) || PHONE_REGEX.test(input);
  RUT_REGEX.lastIndex = 0;
  EMAIL_REGEX.lastIndex = 0;
  PHONE_REGEX.lastIndex = 0;
  return hit;
}
