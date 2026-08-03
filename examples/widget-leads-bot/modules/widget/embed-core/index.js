"use strict";

const fs = require("fs");
const path = require("path");

const DEFAULT_BRAND_NAME = "Asistente Virtual";
const DEFAULT_WELCOME_MESSAGE = "Hola 👋 ¿En qué puedo ayudarte hoy?";
const DEFAULT_PRIMARY_COLOR = "#0f172a";
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

const CORE_SCRIPT_PATH = path.join(__dirname, "widget-core.js");
let cachedCoreScript = null;

function loadCoreScript() {
  if (cachedCoreScript === null) {
    cachedCoreScript = fs.readFileSync(CORE_SCRIPT_PATH, "utf8");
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

function widgetHandler(req, res) {
  const query = req.query || {};
  const slots = loadBotConfigSlots();

  const clientId = String(query.clientId || "demo-client");
  const primaryColor = HEX_COLOR_RE.test(String(query.color || "")) ? String(query.color) : DEFAULT_PRIMARY_COLOR;
  const brandName = slots.brand_name || DEFAULT_BRAND_NAME;
  const welcomeMessage = slots.welcome_message || DEFAULT_WELCOME_MESSAGE;
  const whatsappNumber = slots.whatsapp_number || "";
  const apiUrl = `${resolveBaseUrl(req)}/api/chat`;

  const config = { clientId, apiUrl, brandName, primaryColor, welcomeMessage, whatsappNumber };
  const scriptContent = `window.__RIGBOT_CONFIG = ${JSON.stringify(config)};\n${loadCoreScript()}`;

  res.setHeader("Content-Type", "application/javascript; charset=utf-8");
  res.status(200).send(scriptContent);
}

module.exports = { widgetHandler };
