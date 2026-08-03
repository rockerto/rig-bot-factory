export interface RagChunk {
  id: string;
  text: string;
  similarity: number;
  metadata: Record<string, unknown>;
}

export interface RagResult {
  similarityMax: number;
  chunks: RagChunk[];
}
