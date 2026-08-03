import OpenAI from 'openai';

export interface Embedder {
  embedQuery(text: string): Promise<number[]>;
  readonly model: string;
  readonly dimension: number;
}

export interface OpenAiEmbedderOpts {
  apiKey: string;
  model?: string;
  dimension?: number;
}

/**
 * Embedder real sobre OpenAI text-embedding-3-large (dim 3072 default).
 * Debe matchear la dimensión del index Pinecone que consulta el caller.
 */
export class OpenAiEmbedder implements Embedder {
  readonly model: string;
  readonly dimension: number;
  private readonly client: OpenAI;

  constructor(opts: OpenAiEmbedderOpts) {
    this.client = new OpenAI({ apiKey: opts.apiKey });
    this.model = opts.model ?? process.env['OPENAI_EMBEDDING_MODEL'] ?? 'text-embedding-3-large';
    this.dimension = opts.dimension ?? (Number(process.env['OPENAI_EMBEDDING_DIMENSION']) || 3072);
  }

  async embedQuery(text: string): Promise<number[]> {
    const response = await this.client.embeddings.create({
      model: this.model,
      input: text,
      dimensions: this.dimension,
    });
    const first = response.data[0];
    if (!first) throw new Error('OpenAI embeddings returned empty result');
    return first.embedding;
  }
}
