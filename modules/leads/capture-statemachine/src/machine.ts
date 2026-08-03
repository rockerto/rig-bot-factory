/**
 * Máquina de captura de leads — determinista, no depende del humor del LLM.
 *
 *   idle → awaiting_accept → awaiting_name → awaiting_contact
 *        → awaiting_consent → awaiting_message → done
 *
 * Reglas de negocio:
 * - Se ofrece en los primeros turnos, UNA sola vez (`offered`).
 * - Si dicen que no → declined, y no se vuelve a ofrecer (no acosa).
 * - En canales donde el teléfono ya se conoce (ancla) el paso "contacto"
 *   pregunta si ese mismo número sirve o si prefiere email.
 * - Consentimiento (ej. Ley 19.628 en Chile): pregunta explícita, nunca
 *   pre-marcado. "no" al consentimiento NO aborta la captura (marketing=false).
 * - El lead se guarda aunque falle la notificación (responsabilidad del
 *   caller, la máquina solo emite la acción `save`).
 */
import { detectAffirmative, detectDecline, detectPurchaseIntent } from './detectors';
import { DEFAULT_CAPTURE_COPY, interpolate, type CaptureCopy } from './copy';
import { toE164 } from './util';
import type { CaptureSession, CaptureTenant } from './types';

export type MachineAction =
  | { type: 'reply'; text: string }
  | { type: 'save' };

export interface StepResult {
  session: CaptureSession;
  actions: MachineAction[];
  /** true si la máquina consumió el mensaje (el LLM no debe responder). */
  handled: boolean;
}

const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/;

/** El caller decide CUÁNDO ofrecer; esto arma la oferta. */
export function offerCapture(
  session: CaptureSession,
  tenant: CaptureTenant,
  copy: CaptureCopy = DEFAULT_CAPTURE_COPY,
): StepResult {
  const s: CaptureSession = { ...session, offered: true, state: 'awaiting_accept' };
  return {
    session: s,
    handled: false, // la oferta acompaña la respuesta del LLM, no la reemplaza
    actions: [
      {
        type: 'reply',
        text: interpolate(copy.offer, { business: tenant.businessName, goal: tenant.conversionGoal }),
      },
    ],
  };
}

export function step(
  session: CaptureSession,
  text: string,
  tenant: CaptureTenant,
  copy: CaptureCopy = DEFAULT_CAPTURE_COPY,
): StepResult {
  const s: CaptureSession = { ...session, leadData: { ...session.leadData } };
  const trimmed = text.trim();

  switch (s.state) {
    case 'awaiting_accept': {
      if (detectDecline(trimmed)) {
        s.state = 'declined';
        return {
          session: s,
          handled: true,
          actions: [{ type: 'reply', text: copy.declined }],
        };
      }
      if (detectAffirmative(trimmed)) {
        s.state = 'awaiting_name';
        return {
          session: s,
          handled: true,
          actions: [{ type: 'reply', text: copy.askName }],
        };
      }
      // Ni sí ni no: la conversación sigue libre; la oferta queda en pie.
      return { session: s, handled: false, actions: [] };
    }

    case 'awaiting_name': {
      if (trimmed.length < 2 || detectDecline(trimmed)) {
        return { session: s, handled: true, actions: [{ type: 'reply', text: copy.nameRetry }] };
      }
      s.leadData.name = cleanName(trimmed);
      s.state = 'awaiting_contact';
      return {
        session: s,
        handled: true,
        actions: [{ type: 'reply', text: interpolate(copy.contactPrompt, { name: s.leadData.name }) }],
      };
    }

    case 'awaiting_contact': {
      const email = trimmed.match(EMAIL_RE)?.[0] ?? null;
      if (email) {
        s.leadData.email = email;
        s.leadData.contactInfo = email;
        s.leadData.preferredContactMethod = 'email';
      } else {
        s.leadData.contactInfo = toE164(s.phone);
        s.leadData.preferredContactMethod = 'whatsapp';
      }
      s.state = 'awaiting_consent';
      return {
        session: s,
        handled: true,
        actions: [{ type: 'reply', text: tenant.consentText }],
      };
    }

    case 'awaiting_consent': {
      // Opt-in explícito: solo un SÍ afirmativo marca true.
      const accepted = detectAffirmative(trimmed) && !detectDecline(trimmed);
      s.leadData.consent = {
        marketing: accepted,
        text: tenant.consentText,
        version: tenant.consentVersion,
        captured_at: new Date().toISOString(),
        method: 'whatsapp_explicit_reply',
      };
      s.state = 'awaiting_message';
      return {
        session: s,
        handled: true,
        actions: [
          { type: 'reply', text: accepted ? copy.consentAccepted : copy.consentDeclined },
        ],
      };
    }

    case 'awaiting_message': {
      s.leadData.message = trimmed;
      s.state = 'done';
      s.leadCaptured = true;
      return {
        session: s,
        handled: true,
        actions: [
          { type: 'save' },
          {
            type: 'reply',
            text: interpolate(copy.done, { name: s.leadData.name ?? '', business: tenant.businessName }),
          },
        ],
      };
    }

    case 'declined': {
      // "No" no es para siempre: si DESPUÉS pide explícitamente cotizar/comprar,
      // la captura se reabre. Un "ok/sí" suelto NO basta (ambiguo post-declive)
      // y re-ofrecer proactivamente sería acosar.
      if (detectPurchaseIntent(trimmed)) {
        s.state = 'awaiting_name';
        return {
          session: s,
          handled: true,
          actions: [{ type: 'reply', text: copy.purchaseIntentReopen }],
        };
      }
      return { session: s, handled: false, actions: [] };
    }

    default:
      return { session: s, handled: false, actions: [] };
  }
}

/** Sesión con captura abandonada a mitad (para señales tipo lead.intent_incomplete). */
export function isMidCapture(session: CaptureSession): boolean {
  return (
    session.state === 'awaiting_name' ||
    session.state === 'awaiting_contact' ||
    session.state === 'awaiting_consent' ||
    session.state === 'awaiting_message'
  );
}

function cleanName(raw: string): string {
  return raw
    .replace(/^(me llamo|soy|mi nombre es)\s+/i, '')
    .replace(/[.,!]+$/, '')
    .trim()
    .slice(0, 80);
}
