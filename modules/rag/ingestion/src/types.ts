export interface IngestChunkInput {
  /** Si se omite, se deriva determinísticamente de namespace+sourceId+index+text (permite re-ingesta idempotente: mismo contenido → mismo id → upsert pisa, no duplica). */
  id?: string;
  text: string;
  metadata?: Record<string, string | number | boolean>;
}

export interface IngestChunksParams {
  chunks: IngestChunkInput[];
  /** Namespace Pinecone del tenant/cliente. Obligatorio — es el único mecanismo de aislamiento multi-tenant de este módulo. */
  namespace: string;
  /** Prefijo opcional (ej. id del documento) usado solo para derivar ids de chunks sin id explícito. */
  sourceId?: string;
}

export type Chunker = (
  text: string,
  metadata?: Record<string, string | number | boolean>,
) => IngestChunkInput[];

export interface IngestDocumentParams {
  text: string;
  metadata?: Record<string, string | number | boolean>;
  namespace: string;
  sourceId?: string;
  /** Si se omite, el texto completo se trata como un único chunk (asume texto ya pre-chunkeado por el caller). */
  chunker?: Chunker;
}

export interface IngestResult {
  upserted: number;
  failed: number;
}
