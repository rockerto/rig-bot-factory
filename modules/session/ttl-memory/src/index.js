"use strict";

// Sesión/memoria de conversación con TTL de inactividad. Backend dual:
// Firestore si hay credenciales configuradas (sobrevive cold starts), Map en
// memoria si no (fallback de desarrollo/demo — NO sobrevive un restart del
// proceso). require() de este módulo sin credenciales NO debe lanzar.

const DEFAULT_TTL_MINUTES = 30;
const COLLECTION = "sessions";

function ttlMs() {
  const raw = process.env.SESSION_TTL_MINUTES;
  const minutes = raw ? Number(raw) : DEFAULT_TTL_MINUTES;
  return (Number.isFinite(minutes) && minutes > 0 ? minutes : DEFAULT_TTL_MINUTES) * 60 * 1000;
}

function freshSession() {
  return { messages: [], state: null, expiresAt: Date.now() + ttlMs() };
}

function firestoreConfigured() {
  return Boolean(
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON || process.env.GOOGLE_APPLICATION_CREDENTIALS
  );
}

// ─── Backend Firestore (lazy singleton) ────────────────────────────────────
let cachedDb = null;

function getDb() {
  if (cachedDb) return cachedDb;

  const admin = require("firebase-admin");

  if (!admin.apps.length) {
    const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    const credential = serviceAccountJson
      ? admin.credential.cert(JSON.parse(serviceAccountJson))
      : admin.credential.applicationDefault();
    admin.initializeApp({
      credential,
      ...(process.env.FIREBASE_PROJECT_ID ? { projectId: process.env.FIREBASE_PROJECT_ID } : {}),
    });
  }

  cachedDb = admin.firestore();
  try {
    cachedDb.settings({ ignoreUndefinedProperties: true });
  } catch {
    // Settings ya aplicados por otro import path — idempotente por diseño.
  }
  return cachedDb;
}

async function getSessionFromFirestore(sessionId) {
  const db = getDb();
  const snap = await db.collection(COLLECTION).doc(sessionId).get();
  if (!snap.exists) return null;
  const data = snap.data();
  const lastActivityMs = data.lastActivity?.toMillis ? data.lastActivity.toMillis() : data.lastActivity || 0;
  if (Date.now() - lastActivityMs > ttlMs()) return null;
  return {
    messages: data.messages || [],
    state: data.state ?? null,
    expiresAt: lastActivityMs + ttlMs(),
  };
}

async function saveSessionToFirestore(sessionId, messages, state) {
  const db = getDb();
  const { FieldValue } = require("firebase-admin/firestore");
  await db
    .collection(COLLECTION)
    .doc(sessionId)
    .set(
      { messages, state: state ?? null, lastActivity: FieldValue.serverTimestamp() },
      { merge: true }
    );
}

// ─── Backend en memoria (fallback sin credenciales) ────────────────────────
const memoryStore = new Map();

function getSessionFromMemory(sessionId) {
  const entry = memoryStore.get(sessionId);
  if (!entry) return null;
  if (Date.now() - entry.lastActivity > ttlMs()) {
    memoryStore.delete(sessionId);
    return null;
  }
  return {
    messages: entry.messages,
    state: entry.state,
    expiresAt: entry.lastActivity + ttlMs(),
  };
}

function saveSessionToMemory(sessionId, messages, state) {
  memoryStore.set(sessionId, { messages, state: state ?? null, lastActivity: Date.now() });
}

// ─── Selección de backend (una sola vez por operación, sin dual-write) ─────
async function saveSession(sessionId, messages, state) {
  if (firestoreConfigured()) {
    try {
      await saveSessionToFirestore(sessionId, messages, state);
      return;
    } catch (e) {
      console.warn(`[session] Firestore save falló para ${sessionId}: ${e.message}`);
      return;
    }
  }
  saveSessionToMemory(sessionId, messages, state);
}

// ─── API pública ────────────────────────────────────────────────────────────
async function getSession(sessionId) {
  if (firestoreConfigured()) {
    try {
      const session = await getSessionFromFirestore(sessionId);
      return session || freshSession();
    } catch (e) {
      console.warn(`[session] Firestore get falló para ${sessionId}: ${e.message}`);
      return freshSession();
    }
  }
  return getSessionFromMemory(sessionId) || freshSession();
}

async function appendMessage(sessionId, role, content) {
  const current = await getSession(sessionId);
  const messages = [...current.messages, { role, content, at: Date.now() }];
  await saveSession(sessionId, messages, current.state);
}

async function setState(sessionId, state) {
  const current = await getSession(sessionId);
  await saveSession(sessionId, current.messages, state);
}

module.exports = { getSession, appendMessage, setState };
