import { OpenAiEmbedder } from './embedder';
import { PineconeVectorStore } from './vector_store';
import { VectorRetriever } from './vector_retriever';
import type { RagResult } from './types';

export type { RagChunk, RagResult } from './types';
export type { Embedder, OpenAiEmbedderOpts } from './embedder';
export { OpenAiEmbedder } from './embedder';
export type { VectorStore, PineconeVectorStoreOpts } from './vector_store';
export { PineconeVectorStore } from './vector_store';
export type { Retriever } from './vector_retriever';
export { VectorRetriever } from './vector_retriever';

let singleton: VectorRetriever | null = null;

function getRetriever(): VectorRetriever | null {
  if (singleton) return singleton;

  const openaiKey = process.env['OPENAI_API_KEY'];
  const pineconeKey = process.env['PINECONE_API_KEY'];
  const indexName = process.env['PINECONE_INDEX'];
  if (!openaiKey || !pineconeKey || !indexName) return null;

  const embedder = new OpenAiEmbedder({ apiKey: openaiKey });
  const vectorStore = new PineconeVectorStore({
    apiKey: pineconeKey,
    indexName,
    namespace: process.env['PINECONE_NAMESPACE'],
  });
  singleton = new VectorRetriever(embedder, vectorStore);
  return singleton;
}

/**
 * rag.retrieve — embeddea la query y consulta Pinecone TopK con score.
 * Degrada a { similarityMax: 0, chunks: [] } si faltan credenciales o falla
 * la llamada; nunca lanza.
 */
export async function retrieve(query: string, topK?: number): Promise<RagResult> {
  const retriever = getRetriever();
  if (!retriever) {
    console.warn(
      '[rag/pinecone-retriever] falta configuración (OPENAI_API_KEY / PINECONE_API_KEY / PINECONE_INDEX)',
    );
    return { similarityMax: 0, chunks: [] };
  }
  return retriever.retrieve(query, topK);
}
