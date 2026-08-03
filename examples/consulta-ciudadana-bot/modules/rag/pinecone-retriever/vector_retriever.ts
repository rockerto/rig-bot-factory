import type { RagResult } from './types';
import type { Embedder } from './embedder';
import type { VectorStore } from './vector_store';

export interface Retriever {
  retrieve(query: string, topK?: number): Promise<RagResult>;
}

const DEFAULT_TOP_K = 10;

/**
 * Retriever real: embeddea la query y consulta el vector store.
 *
 * Resiliente: si embedQuery falla (429 quota, red, etc.) o el vector store
 * arroja, retorna { similarityMax: 0, chunks: [] } en vez de lanzar. El caller
 * (conversation-engine) debe tratar ese resultado como "sin evidencia", no
 * como un error.
 */
export class VectorRetriever implements Retriever {
  constructor(
    private readonly embedder: Embedder,
    private readonly vectorStore: VectorStore,
  ) {}

  async retrieve(query: string, topK: number = DEFAULT_TOP_K): Promise<RagResult> {
    try {
      const queryVector = await this.embedder.embedQuery(query);
      return await this.vectorStore.query(queryVector, topK);
    } catch (err) {
      console.warn('[rag/pinecone-retriever] retrieve falló, degradando:', (err as Error).message);
      return { similarityMax: 0, chunks: [] };
    }
  }
}
