"use strict";

const fs = require("fs");
const path = require("path");

const DEFAULT_BRAND_NAME = "Asistente Virtual";
const DEFAULT_SYSTEM_PROMPT = "Eres un asistente virtual util, profesional y conciso.";
const DEFAULT_LIMITS = {
  calendarQueryDays: 7,
  calendarMaxUserRequestDays: 21,
  maxSuggestions: 5,
  plan: "default",
};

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

function loadBotConfigFile() {
  try {
    const raw = fs.readFileSync(path.join(process.cwd(), "bot.config.json"), "utf8");
    return JSON.parse(raw);
  } catch (err) {
    return null;
  }
}

// Fallback white-label: sin Firestore disponible, el branding sale de los
// slots que el assembler escribió en bot.config.json (brand_name, system_prompt).
function getFallbackDefaults() {
  const botConfig = loadBotConfigFile();
  const slots = (botConfig && botConfig.slots) || {};
  return {
    brandName: slots.brand_name || DEFAULT_BRAND_NAME,
    systemPrompt: slots.system_prompt || DEFAULT_SYSTEM_PROMPT,
  };
}

async function fetchClientDoc(clientId) {
  const admin = loadFirebaseAdmin();
  if (!admin || typeof admin.isConfigured !== "function" || !admin.isConfigured()) {
    return null;
  }
  try {
    const db = admin.getFirestore();
    const snap = await db.collection("clients").doc(clientId).get();
    return snap.exists ? snap.data() : null;
  } catch (err) {
    return null;
  }
}

async function getConfig(clientId) {
  const fallback = getFallbackDefaults();
  const raw = clientId ? await fetchClientDoc(clientId) : null;

  const systemPrompt = (raw && raw.basePrompt) || fallback.systemPrompt;
  const brandName = (raw && (raw.botName || raw.name)) || fallback.brandName;

  const limits = {
    calendarQueryDays: Number(raw && raw.calendarQueryDays) || DEFAULT_LIMITS.calendarQueryDays,
    calendarMaxUserRequestDays:
      Number(raw && raw.calendarMaxUserRequestDays) || DEFAULT_LIMITS.calendarMaxUserRequestDays,
    maxSuggestions:
      raw && raw.maxSuggestions !== undefined ? Number(raw.maxSuggestions) : DEFAULT_LIMITS.maxSuggestions,
    plan: (raw && raw.plan) || DEFAULT_LIMITS.plan,
  };

  return { systemPrompt, brandName, limits, raw: raw || null };
}

module.exports = { getConfig };
