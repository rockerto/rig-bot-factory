import OpenAI from 'openai';

export interface Embedder {
  /** Un item por texto de entrada, en el mismo orden. `null` = ese texto falló (batch parcial). */
  embed(texts: string[]): Promise<Array<number[] | null>>;
  readonly model: string;
  readonly dimension: number;
}

export interface OpenAiEmbedderOpts {
  apiKey: string;
}

/**
 * Embedder real sobre OpenAI text-embedding-3-large (dim 3072 fijo — debe
 * matchear la dimensión del index Pinecone al crearlo).
 */
export class OpenAiEmbedder implements Embedder {
  readonly model = 'text-embedding-3-large';
  readonly dimension = 3072;
  private readonly client: OpenAI;

  constructor(opts: OpenAiEmbedderOpts) {
    this.client = new OpenAI({ apiKey: opts.apiKey });
  }

  async embed(texts: string[]): Promise<Array<number[] | null>> {
    if (texts.length === 0) return [];
    const response = await this.client.embeddings.create({
      model: this.model,
      input: texts,
      dimensions: this.dimension,
    });
    return texts.map((_, i) => response.data[i]?.embedding ?? null);
  }
}
