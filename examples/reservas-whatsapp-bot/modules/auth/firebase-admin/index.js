"use strict";

// Lazy singleton: nunca inicializa Firebase Admin en require-time.
// require() de este módulo sin credenciales configuradas NO debe lanzar.
let cachedApp = null;
let cachedDb = null;
let initAttempted = false;

function resolveCredential(admin) {
  const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (serviceAccountJson) {
    let parsed;
    try {
      parsed = JSON.parse(serviceAccountJson);
    } catch (err) {
      throw new Error(
        "FIREBASE_SERVICE_ACCOUNT_JSON no es un JSON válido: " + err.message
      );
    }
    return admin.credential.cert(parsed);
  }

  if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    return admin.credential.applicationDefault();
  }

  return null;
}

function isConfigured() {
  return Boolean(
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON ||
      process.env.GOOGLE_APPLICATION_CREDENTIALS
  );
}

function getAdmin() {
  if (cachedApp) return cachedApp;

  if (!isConfigured()) {
    throw new Error(
      "Firebase Admin sin credenciales: define GOOGLE_APPLICATION_CREDENTIALS " +
        "(ruta a archivo) o FIREBASE_SERVICE_ACCOUNT_JSON (JSON del service account como string)."
    );
  }

  // require() diferido: firebase-admin no se carga hasta el primer uso real.
  const admin = require("firebase-admin");

  if (admin.apps.length) {
    cachedApp = admin.apps[0];
    return cachedApp;
  }

  const credential = resolveCredential(admin);
  const projectId = process.env.FIREBASE_PROJECT_ID;

  cachedApp = admin.initializeApp({
    credential,
    ...(projectId ? { projectId } : {}),
  });

  return cachedApp;
}

function getFirestore() {
  if (cachedDb) return cachedDb;

  const app = getAdmin();
  const admin = require("firebase-admin");

  cachedDb = admin.firestore(app);

  if (!initAttempted) {
    initAttempted = true;
    try {
      cachedDb.settings({ ignoreUndefinedProperties: true });
    } catch {
      // Settings ya aplicados por otro import path — idempotente por diseño.
    }
  }

  return cachedDb;
}

module.exports = { getAdmin, getFirestore, isConfigured };
