import { Pinecone } from '@pinecone-database/pinecone';
import type { RagResult } from './types';

export interface VectorStore {
  query(queryVector: number[], topK: number): Promise<RagResult>;
}

export interface PineconeVectorStoreOpts {
  apiKey: string;
  indexName: string;
  /** Namespace del index. Debe coincidir con el namespace usado al indexar los documentos. Default '' (namespace raíz). */
  namespace?: string;
}

/**
 * Vector store real sobre Pinecone serverless.
 */
export class PineconeVectorStore implements VectorStore {
  private readonly index: ReturnType<Pinecone['index']>;
  private readonly namespace: string;

  constructor(opts: PineconeVectorStoreOpts) {
    const pc = new Pinecone({ apiKey: opts.apiKey });
    this.index = pc.index(opts.indexName);
    this.namespace = opts.namespace ?? '';
  }

  async query(queryVector: number[], topK: number): Promise<RagResult> {
    try {
      const result = await this.index.namespace(this.namespace).query({
        vector: queryVector,
        topK,
        includeMetadata: true,
      });

      const chunks = (result.matches ?? []).map((m) => {
        const meta = (m.metadata ?? {}) as Record<string, unknown>;
        return {
          id: m.id,
          text: typeof meta['text'] === 'string' ? (meta['text'] as string) : '',
          similarity: m.score ?? 0,
          metadata: meta,
        };
      });

      return {
        similarityMax: chunks[0]?.similarity ?? 0,
        chunks,
      };
    } catch (err) {
      console.error('[rag/pinecone-retriever] query error:', err);
      // Fallback: vacío para que el conversation-engine dispare su propio safe-fallback.
      return { similarityMax: 0, chunks: [] };
    }
  }
}
