import { Store, MemoryStore, createPgPool, PgJSONStore } from '../../infrastructure/adapters/DB';
import { Transcript, TranscriptChunk } from '../../domain/models/Transcript';
import { config } from '../../config';
import { AIAdapter } from '../../infrastructure/adapters/AIAdapter';

export class TranscriptService {
  private store: Store<Transcript>;
  private ai: AIAdapter;
  constructor(opts?: { store?: Store<Transcript>; ai?: AIAdapter }) {
    const pool = createPgPool(config.db.url);
    this.store = opts?.store || (pool ? new PgJSONStore<Transcript>(pool, 'tele_transcripts') : new MemoryStore<Transcript>());
    this.ai = opts?.ai || new AIAdapter();
  }
  async append(sessionId: string, chunk: TranscriptChunk) {
    const id = sessionId; // 1 transcript per session
    const t = (await this.store.get(id)) || { id, sessionId, chunks: [] };
    t.chunks.push(chunk);
    await this.store.set(id, t);
    return t;
  }
  async get(sessionId: string) {
    return this.store.get(sessionId);
  }
  async suggest(sessionId: string) {
    const t = await this.get(sessionId);
    const lines = t?.chunks.map(c => `${c.speaker}: ${c.text}`) || [];
    return this.ai.suggestNextQuestions(sessionId, lines);
  }
}
