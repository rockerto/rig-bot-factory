"use strict";

// Segmentación de texto en chunks con overlap para RAG (indexado en vector store).
// Char-based, no tokenizer real — "maxTokens" aquí es un conteo de caracteres
// (aproximación barata, sin dependencia de tiktoken/similares). Ver gotchas.
function chunkText(text, { maxTokens = 800, overlap = 100 } = {}) {
  if (!text || typeof text !== "string" || text.trim().length < 50) return [];

  const chunks = [];
  let startIndex = 0;
  let index = 0;

  while (startIndex < text.length) {
    const endIndex = Math.min(startIndex + maxTokens, text.length);
    chunks.push({ text: text.substring(startIndex, endIndex), index });
    index += 1;

    // Avanza por maxTokens menos el overlap.
    startIndex += maxTokens - overlap;

    // Corta si no hay avance (overlap >= maxTokens) para evitar loop infinito.
    if (startIndex >= text.length || maxTokens <= overlap) break;
  }

  return chunks;
}

// pdf-parse v2 exporta la clase PDFParse (no una función default) — la firma
// vieja `pdfParse(buffer)` fallaba SIEMPRE con "pdfParse is not a function".
async function extractPdfText(buffer) {
  if (typeof global !== "undefined" && typeof global.DOMMatrix === "undefined") {
    global.DOMMatrix = class DOMMatrix {};
  }

  const { PDFParse } = require("pdf-parse");
  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  try {
    const result = await parser.getText();
    return result?.text || null;
  } finally {
    await parser.destroy?.();
  }
}

module.exports = { chunkText, extractPdfText };
