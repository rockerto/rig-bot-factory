/**
 * Tipos mínimos que necesita la máquina de captura. No son el `Session`
 * completo de ningún bot concreto — el caller mapea su sesión real a este
 * shape (o lo extiende) antes de llamar a `step`/`offerCapture`.
 */

export type CaptureState =
  | 'idle'
  | 'awaiting_accept'
  | 'awaiting_name'
  | 'awaiting_contact'
  | 'awaiting_consent'
  | 'awaiting_message'
  | 'done'
  | 'declined';

export interface ConsentBlock {
  marketing: boolean;
  text: string;
  version: string;
  captured_at: string;
  method: string;
}

export interface LeadData {
  name: string | null;
  contactInfo: string | null;
  email: string | null;
  rut: string | null;
  preferredContactMethod: string | null;
  message: string | null;
  consent: ConsentBlock | null;
}

export interface CaptureSession {
  /** Ancla del canal (teléfono en dígitos, sin '+', u otro identificador estable). */
  phone: string;
  state: CaptureState;
  /** La captura se ofrece UNA sola vez; si declinan, no se acosa. */
  offered: boolean;
  leadData: LeadData;
  leadCaptured: boolean;
}

/** Datos del negocio/bot que necesita la máquina — subconjunto white-label de la config del tenant. */
export interface CaptureTenant {
  businessName: string;
  /** Qué es "convertir" para este negocio (demo, cotización, visita, compra). */
  conversionGoal: string;
  /** Copy del opt-in de marketing (Ley 19.628 — explícito, nunca pre-marcado). */
  consentText: string;
  consentVersion: string;
}

export type DetectorKind = 'urgency' | 'wrong_number' | 'out_of_area' | 'rut';

export interface DetectorResult {
  kind: DetectorKind;
  matched: boolean;
  /** Para rut: el RUT normalizado extraído. Para out_of_area/wrong_number: la frase gatillo. */
  value: string | null;
}
