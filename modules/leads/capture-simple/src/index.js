"use strict";

// Máquina de estados pura para captura de leads en 3 pasos: nombre -> contacto -> mensaje.
// No hay LLM: la detección de nombre/contacto/afirmación-negación es heurística por regex,
// igual que en los orígenes. detectAndCapture() no hace I/O — persistLead() es la única función
// con efectos, y degrada sola si Firestore no está configurado.

const STEPS = {
  IDLE: null,
  OFFERED: "offered",
  AWAITING_NAME: "awaiting_name",
  AWAITING_CONTACT: "awaiting_contact",
  AWAITING_MESSAGE: "awaiting_message",
  COMPLETED: "completed_this_session",
  DECLINED: "declined_this_session",
  POSTPONED: "postponed_in_session",
};

const DEFAULT_PROMPTS = {
  offer: "Para ayudarte de forma más directa, ¿te gustaría dejar tu nombre y un dato de contacto?",
  askName: "¡Claro! ¿Cuál es tu nombre?",
  askContact: "Gracias, {userName}. ¿Me confirmas tu correo o número de teléfono?",
  askMessage: "Perfecto, {userName}. ¿Quieres agregar algún mensaje o consulta? (puedes escribir 'no' para omitir)",
  confirmation: "¡Listo, {userName}! Ya registramos tus datos, te contactaremos a la brevedad.",
  declined: "Entendido, sin problema. Si cambias de opinión más adelante, avísame.",
};

const AFFIRMATIVE_KEYWORDS = ["sí", "si", "ok", "dale", "bueno", "ya", "porfa", "acepto", "claro", "sipi", "sip"];
const NEGATIVE_KEYWORDS = ["no", "no gracias", "ahora no", "después", "quizás más tarde"];
const NAME_PREFIXES = ["soy ", "me llamo ", "mi nombre es "];
const PHONE_REGEX = /(?:\+?56\s?)?9\s?[0-9]{4}\s?[0-9]{4}/g;
const EMAIL_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;

function capitalizeName(name) {
  if (!name) return "";
  return name
    .split(" ")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
}

function cleanPotentialName(text) {
  let name = text.toLowerCase();
  NAME_PREFIXES.forEach((prefix) => {
    if (name.startsWith(prefix)) {
      name = name.substring(prefix.length);
    }
  });
  return name.replace(/,/g, "").trim();
}

function parseIntelligentLeadData(message) {
  const phoneMatch = message.match(PHONE_REGEX);
  const emailMatch = message.match(EMAIL_REGEX);
  const contactInfo = phoneMatch ? phoneMatch[0] : emailMatch ? emailMatch[0] : null;

  let textWithoutContact = message;
  if (contactInfo) {
    textWithoutContact = textWithoutContact.replace(contactInfo, "");
  }
  const potentialName = cleanPotentialName(textWithoutContact);

  return {
    name: potentialName && potentialName.length > 1 && potentialName.length < 50 ? capitalizeName(potentialName) : null,
    contactInfo,
  };
}

function fillTemplate(tpl, vars) {
  return Object.keys(vars || {}).reduce(
    (text, key) => text.split(`{${key}}`).join(vars[key] || ""),
    tpl
  );
}

function normalizeState(state) {
  const s = state || {};
  return {
    step: s.step || STEPS.IDLE,
    data: {
      name: (s.data && s.data.name) || "",
      contactInfo: (s.data && s.data.contactInfo) || "",
      userMessage: (s.data && s.data.userMessage) || "",
    },
    declinedInSession: Boolean(s.declinedInSession),
  };
}

function noOpResult(state) {
  return { state, capturing: false, prompt: null, lead: null };
}

function detectAndCapture({ state, message, prompts, sourceUrl } = {}) {
  const s = normalizeState(state);
  const p = { ...DEFAULT_PROMPTS, ...prompts };
  const msg = typeof message === "string" ? message.trim() : "";
  const lowerMessage = msg.toLowerCase();

  switch (s.step) {
    case STEPS.OFFERED: {
      const isAffirmative = AFFIRMATIVE_KEYWORDS.some((k) => lowerMessage === k || lowerMessage.startsWith(k + " "));
      const isNegative = NEGATIVE_KEYWORDS.some((k) => lowerMessage === k || lowerMessage.startsWith(k + " "));

      if (isAffirmative) {
        return { state: { ...s, step: STEPS.AWAITING_NAME }, capturing: true, prompt: p.askName, lead: null };
      }
      if (isNegative) {
        const nextState = { ...s, step: STEPS.DECLINED, declinedInSession: true };
        return { state: nextState, capturing: false, prompt: p.declined, lead: null };
      }

      // Respuesta ambigua: el usuario pudo haber contestado directo con nombre/contacto.
      const parsed = parseIntelligentLeadData(msg);
      if (parsed.name && parsed.contactInfo) {
        const data = { ...s.data, name: parsed.name, contactInfo: parsed.contactInfo };
        const nextState = { ...s, step: STEPS.AWAITING_MESSAGE, data };
        return { state: nextState, capturing: true, prompt: fillTemplate(p.askMessage, { userName: parsed.name }), lead: null };
      }
      if (parsed.name) {
        const data = { ...s.data, name: parsed.name };
        const nextState = { ...s, step: STEPS.AWAITING_CONTACT, data };
        return { state: nextState, capturing: true, prompt: fillTemplate(p.askContact, { userName: parsed.name }), lead: null };
      }
      if (parsed.contactInfo) {
        const data = { ...s.data, contactInfo: parsed.contactInfo };
        const nextState = { ...s, step: STEPS.AWAITING_NAME, data };
        return { state: nextState, capturing: true, prompt: p.askName, lead: null };
      }

      // Sin señal de nombre/contacto: se pospone y el caller trata el mensaje como consulta general.
      return noOpResult({ ...s, step: STEPS.POSTPONED });
    }

    case STEPS.AWAITING_NAME: {
      const parsed = parseIntelligentLeadData(msg);
      const name = parsed.name || capitalizeName(msg);
      const data = { ...s.data, name };

      if (parsed.contactInfo) {
        data.contactInfo = parsed.contactInfo;
        const nextState = { ...s, step: STEPS.AWAITING_MESSAGE, data };
        return { state: nextState, capturing: true, prompt: fillTemplate(p.askMessage, { userName: name }), lead: null };
      }

      const nextState = { ...s, step: STEPS.AWAITING_CONTACT, data };
      return { state: nextState, capturing: true, prompt: fillTemplate(p.askContact, { userName: name }), lead: null };
    }

    case STEPS.AWAITING_CONTACT: {
      const parsed = parseIntelligentLeadData(msg);
      const contactInfo = parsed.contactInfo || msg;
      const data = { ...s.data, contactInfo };
      const nextState = { ...s, step: STEPS.AWAITING_MESSAGE, data };
      return { state: nextState, capturing: true, prompt: fillTemplate(p.askMessage, { userName: data.name }), lead: null };
    }

    case STEPS.AWAITING_MESSAGE: {
      const data = { ...s.data, userMessage: msg };
      const lead = {
        name: data.name || null,
        contactInfo: data.contactInfo || null,
        userMessage: data.userMessage || null,
        sourceUrl: sourceUrl || null,
      };
      const nextState = {
        step: STEPS.COMPLETED,
        data: { name: "", contactInfo: "", userMessage: "" },
        declinedInSession: s.declinedInSession,
      };
      return {
        state: nextState,
        capturing: false,
        prompt: fillTemplate(p.confirmation, { userName: lead.name || "" }),
        lead,
      };
    }

    default:
      // IDLE, OFFERED ya resuelto, COMPLETED, DECLINED o POSTPONED: no hay flujo activo que procesar.
      return noOpResult(s);
  }
}

// Módulo hermano opcional (modules/auth/firebase-admin). Solo existe si el
// escenario ensamblado lo incluyó — por eso el require va lazy + try/catch,
// nunca en el top-level del archivo.
let firebaseAdmin = null;
let firebaseAdminLoadAttempted = false;

function loadFirebaseAdmin() {
  if (firebaseAdminLoadAttempted) return firebaseAdmin;
  firebaseAdminLoadAttempted = true;
  try {
    firebaseAdmin = require("../../auth/firebase-admin");
  } catch (err) {
    firebaseAdmin = null;
  }
  return firebaseAdmin;
}

async function persistLead(lead, { clientId } = {}) {
  const record = {
    name: (lead && lead.name) || null,
    contactInfo: (lead && lead.contactInfo) || null,
    userMessage: (lead && lead.userMessage) || null,
    sourceUrl: (lead && lead.sourceUrl) || null,
    clientId: clientId || null,
  };

  const admin = loadFirebaseAdmin();
  if (admin && typeof admin.isConfigured === "function" && admin.isConfigured() && clientId) {
    try {
      const db = admin.getFirestore();
      const ref = await db
        .collection("clients")
        .doc(clientId)
        .collection("leads")
        .add({ ...record, status: "nuevo", createdAt: new Date() });
      return { persisted: true, storage: "firestore", leadId: ref.id };
    } catch (err) {
      console.error(`[LEAD] Error al guardar en Firestore para clientId ${clientId}: ${err.message}`);
      // cae al fallback de log estructurado
    }
  }

  console.log("[LEAD]", JSON.stringify({ ...record, capturedAt: new Date().toISOString() }));
  return { persisted: false, storage: "log", leadId: null };
}

module.exports = { detectAndCapture, persistLead, STEPS, DEFAULT_PROMPTS };
