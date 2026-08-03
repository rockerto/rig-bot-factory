import { createHash } from 'node:crypto';
import { OpenAiEmbedder } from './embedder';
import type { Embedder } from './embedder';
import { PineconeStore } from './pinecone_store';
import type {
  IngestChunkInput,
  IngestChunksParams,
  IngestDocumentParams,
  IngestResult,
} from './types';

export type { Embedder, OpenAiEmbedderOpts } from './embedder';
export { OpenAiEmbedder } from './embedder';
export type { PineconeRecord } from './pinecone_store';
export { PineconeStore } from './pinecone_store';
export type {
  Chunker,
  IngestChunkInput,
  IngestChunksParams,
  IngestDocumentParams,
  IngestResult,
} from './types';

/** Límite seguro de textos por request de embeddings (API OpenAI). */
const EMBED_BATCH_SIZE = 100;

let embedderSingleton: Embedder | null = null;
let storeSingleton: PineconeStore | null = null;

function getEmbedder(): Embedder {
  if (embedderSingleton) return embedderSingleton;
  const apiKey = process.env['OPENAI_API_KEY'];
  if (!apiKey) throw new Error('[rag/ingestion] falta OPENAI_API_KEY');
  embedderSingleton = new OpenAiEmbedder({ apiKey });
  return embedderSingleton;
}

function getStore(): PineconeStore {
  if (storeSingleton) return storeSingleton;
  const apiKey = process.env['PINECONE_API_KEY'];
  const indexName = process.env['PINECONE_INDEX'];
  if (!apiKey || !indexName) throw new Error('[rag/ingestion] falta PINECONE_API_KEY / PINECONE_INDEX');
  storeSingleton = new PineconeStore({ apiKey, indexName });
  return storeSingleton;
}

function deriveChunkId(namespace: string, sourceId: string | undefined, index: number, text: string): string {
  const hash = createHash('sha256')
    .update(`${namespace}:${sourceId ?? ''}:${index}:${text}`)
    .digest('hex')
    .slice(0, 16);
  return `chunk_${hash}`;
}

/**
 * rag.ingest — embeddea un batch de chunks y los upsertea a Pinecone en el
 * namespace dado. Nunca degrada en silencio: si faltan credenciales o falla
 * el upsert, lanza (a diferencia de rag.retrieve, esto es una escritura
 * explícita y un fallo silencioso perdería contenido de la KB).
 */
export async function ingestChunks(params: IngestChunksParams): Promise<IngestResult> {
  const { chunks, namespace, sourceId } = params;
  if (!namespace) throw new Error('[rag/ingestion] namespace requerido (aislamiento multi-tenant)');
  if (chunks.length === 0) return { upserted: 0, failed: 0 };

  const embedder = getEmbedder();
  const prepared = chunks.map((c: IngestChunkInput, i: number) => ({
    id: c.id ?? deriveChunkId(namespace, sourceId, i, c.text),
    text: c.text,
    metadata: c.metadata ?? {},
  }));

  const embedded: Array<{ id: string; text: string; metadata: Record<string, string | number | boolean>; embedding: number[] }> = [];
  let failed = 0;

  for (let i = 0; i < prepared.length; i += EMBED_BATCH_SIZE) {
    const batch = prepared.slice(i, i + EMBED_BATCH_SIZE);
    try {
      const vectors = await embedder.embed(batch.map((c) => c.text));
      for (let j = 0; j < batch.length; j++) {
        const embedding = vectors[j];
        const item = batch[j];
        if (!embedding || !item) {
          failed++;
          continue;
        }
        embedded.push({ ...item, embedding });
      }
    } catch (err) {
      console.error('[rag/ingestion] embed batch error:', err);
      failed += batch.length;
    }
  }

  if (embedded.length === 0) {
    return { upserted: 0, failed };
  }

  const store = getStore();
  const records = embedded.map((c) => ({
    id: c.id,
    values: c.embedding,
    metadata: { ...c.metadata, text: c.text },
  }));
  const upserted = await store.upsert(namespace, records);

  return { upserted, failed };
}

/**
 * rag.ingest — variante documento completo. Si se pasa `chunker`, se usa
 * para partir `text` en chunks; si se omite, `text` se trata como un único
 * chunk (asume que el caller ya lo pre-chunkeó aguas arriba).
 */
export async function ingestDocument(params: IngestDocumentParams): Promise<IngestResult> {
  const { text, metadata, namespace, sourceId, chunker } = params;
  const chunks: IngestChunkInput[] = chunker ? chunker(text, metadata) : [{ text, metadata }];
  return ingestChunks({ chunks, namespace, sourceId });
}

/** rag.ingest — borra TODOS los vectores de un namespace (ej. al eliminar un tenant o resetear su KB). */
export async function deleteNamespace(namespace: string): Promise<void> {
  if (!namespace) throw new Error('[rag/ingestion] namespace requerido');
  const store = getStore();
  await store.deleteNamespace(namespace);
}
