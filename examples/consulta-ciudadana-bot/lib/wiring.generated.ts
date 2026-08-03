// AUTOGENERADO por constructor/assemble.mjs — no editar a mano.
import * as engineMod from '../modules/conversation-engine/rag-restricted/index';
import * as dep0 from '../modules/rag/pinecone-retriever/index';
import * as widgetMod from '../modules/widget/citizen-buttons/index.js';

export const engine = {
  reply: (p: { messages: Array<{ role: string; content: string }>; config: Record<string, unknown> }) =>
    (engineMod as unknown as { reply: (x: unknown) => Promise<string> }).reply({ ...p, deps: { retrieve: (dep0 as { retrieve?: unknown }).retrieve } }),
};
export const renderWidgetJs: ((p: { query: Record<string, string>; baseUrl: string }) => string) | null =
  (widgetMod as { renderWidgetJs?: (p: { query: Record<string, string>; baseUrl: string }) => string }).renderWidgetJs ?? null;
