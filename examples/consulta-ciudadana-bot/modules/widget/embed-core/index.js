"use strict";

const fs = require("fs");
const path = require("path");

const DEFAULT_BRAND_NAME = "Asistente Virtual";
const DEFAULT_WELCOME_MESSAGE = "Hola 👋 ¿En qué puedo ayudarte hoy?";
const DEFAULT_PRIMARY_COLOR = "#0f172a";
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

// __dirname no sobrevive al bundler de Next (ruta virtual /ROOT/...); en ese
// caso se resuelve contra process.cwd() + mount canónico del módulo.
const CORE_SCRIPT_CANDIDATES = [
  path.join(__dirname, "widget-core.js"),
  path.join(process.cwd(), "modules", "widget", "embed-core", "widget-core.js"),
];
let cachedCoreScript = null;

function loadCoreScript() {
  if (cachedCoreScript === null) {
    for (const candidate of CORE_SCRIPT_CANDIDATES) {
      try {
        cachedCoreScript = fs.readFileSync(candidate, "utf8");
        break;
      } catch (err) { /* siguiente candidato */ }
    }
    if (cachedCoreScript === null) throw new Error("no se encontró widget-core.js en " + CORE_SCRIPT_CANDIDATES.join(" ni "));
  }
  return cachedCoreScript;
}

// Branding blanco: brand_name/welcome_message/whatsapp_number salen de los
// slots que el assembler escribió en bot.config.json (bot_id/brand_name los
// declara el módulo base, no este). Ausencia de archivo => defaults neutros.
function loadBotConfigSlots() {
  try {
    const raw = fs.readFileSync(path.join(process.cwd(), "bot.config.json"), "utf8");
    const parsed = JSON.parse(raw);
    return (parsed && parsed.slots) || {};
  } catch (err) {
    return {};
  }
}

function resolveBaseUrl(req) {
  const forwardedProto = req.headers["x-forwarded-proto"];
  const proto = (forwardedProto ? String(forwardedProto).split(",")[0] : req.protocol) || "https";
  return `${proto}://${req.headers.host}`;
}

// Núcleo puro, independiente del framework HTTP: recibe query plana + baseUrl
// y devuelve el JS del widget con la config inyectada.
function renderWidgetJs({ query = {}, baseUrl = "" } = {}) {
  const slots = loadBotConfigSlots();

  const clientId = String(query.clientId || "demo-client");
  const primaryColor = HEX_COLOR_RE.test(String(query.color || "")) ? String(query.color) : DEFAULT_PRIMARY_COLOR;
  const brandName = slots.brand_name || DEFAULT_BRAND_NAME;
  const welcomeMessage = slots.welcome_message || DEFAULT_WELCOME_MESSAGE;
  const whatsappNumber = slots.whatsapp_number || "";
  const apiUrl = `${baseUrl}/api/chat`;

  const config = { clientId, apiUrl, brandName, primaryColor, welcomeMessage, whatsappNumber };
  return `window.__RIGBOT_CONFIG = ${JSON.stringify(config)};\n${loadCoreScript()}`;
}

function widgetHandler(req, res) {
  const scriptContent = renderWidgetJs({ query: req.query || {}, baseUrl: resolveBaseUrl(req) });
  res.setHeader("Content-Type", "application/javascript; charset=utf-8");
  res.status(200).send(scriptContent);
}

module.exports = { widgetHandler, renderWidgetJs };
