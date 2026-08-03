import { Pinecone } from '@pinecone-database/pinecone';

/** Pinecone rechaza metadata de más de ~40KB por record; el texto del chunk se recorta a este límite. */
const METADATA_TEXT_MAX_CHARS = 40000;

/** Límite seguro de records por request de upsert. */
const UPSERT_BATCH_SIZE = 100;

export interface PineconeRecord {
  id: string;
  values: number[];
  metadata: Record<string, string | number | boolean>;
}

export class PineconeStore {
  private readonly index: ReturnType<Pinecone['index']>;

  constructor(opts: { apiKey: string; indexName: string }) {
    const pc = new Pinecone({ apiKey: opts.apiKey });
    this.index = pc.index(opts.indexName);
  }

  async upsert(namespace: string, records: PineconeRecord[]): Promise<number> {
    if (records.length === 0) return 0;

    const truncated = records.map((r) => ({
      ...r,
      metadata: { ...r.metadata, text: String(r.metadata['text'] ?? '').slice(0, METADATA_TEXT_MAX_CHARS) },
    }));

    let upserted = 0;
    for (let i = 0; i < truncated.length; i += UPSERT_BATCH_SIZE) {
      const slice = truncated.slice(i, i + UPSERT_BATCH_SIZE);
      await this.index.namespace(namespace).upsert(slice);
      upserted += slice.length;
    }
    return upserted;
  }

  async deleteNamespace(namespace: string): Promise<void> {
    await this.index.namespace(namespace).deleteAll();
  }
}
