import { Store, MemoryStore } from '../../infrastructure/adapters/DB';
import { SOAPNote } from '../../domain/models/SOAPNote';
import { AIAdapter } from '../../infrastructure/adapters/AIAdapter';
import { FHIRAdapter } from '../../infrastructure/adapters/FHIRAdapter';
import { FileNestAdapter } from '../../infrastructure/adapters/FileNestAdapter';
import { v4 as uuidv4 } from 'uuid';

export class SoapService {
  private notes: Store<SOAPNote>;
  private ai: AIAdapter;
  private fhir: FHIRAdapter;
  private file: FileNestAdapter;
  constructor(opts?: { store?: Store<SOAPNote>; ai?: AIAdapter; fhir?: FHIRAdapter; file?: FileNestAdapter }) {
    this.notes = opts?.store || new MemoryStore<SOAPNote>();
    this.ai = opts?.ai || new AIAdapter();
    this.fhir = opts?.fhir || new FHIRAdapter();
    this.file = opts?.file || new FileNestAdapter();
  }
  async generate(sessionId: string, transcript: string[]) {
    const note = await this.ai.generateSOAP(sessionId, transcript);
    const pub = await this.fhir.publish(note);
    note.fhir = { ...note.fhir, ...pub };
    await this.notes.set(note.id, note);
    await this.file.put(`soap/${note.id}.json`, JSON.stringify(note));
    return note;
  }
  async get(noteId: string) {
    return this.notes.get(noteId);
  }

  async persistFromDraft(sessionId: string, draft: string) {
    const sections = this.parseDraft(draft);
    const note: SOAPNote = {
      id: uuidv4(),
      sessionId,
      subject: sections.subject,
      objective: sections.objective,
      assessment: sections.assessment,
      plan: sections.plan,
      fhir: {},
      createdAt: new Date().toISOString()
    };
    const pub = await this.fhir.publish(note);
    note.fhir = { ...note.fhir, ...pub };
    await this.notes.set(note.id, note);
    await this.file.put(`soap/${note.id}.txt`, draft);
    return note;
  }

  private parseDraft(draft: string) {
    const lines = draft.split(/\r?\n/);
    let current: 'S'|'O'|'A'|'P' = 'S';
    const buckets: Record<string,string[]> = { S: [], O: [], A: [], P: [] } as any;
    for (const raw of lines) {
      const line = raw.trim();
      if (/^S\s*:/.test(line)) { current = 'S'; buckets.S.push(line.replace(/^S\s*:\s*/i,'')); continue; }
      if (/^O\s*:/.test(line)) { current = 'O'; buckets.O.push(line.replace(/^O\s*:\s*/i,'')); continue; }
      if (/^A\s*:/.test(line)) { current = 'A'; buckets.A.push(line.replace(/^A\s*:\s*/i,'')); continue; }
      if (/^P\s*:/.test(line)) { current = 'P'; buckets.P.push(line.replace(/^P\s*:\s*/i,'')); continue; }
      buckets[current].push(line);
    }
    return {
      subject: buckets.S.join('\n'),
      objective: buckets.O.join('\n'),
      assessment: buckets.A.join('\n'),
      plan: buckets.P.join('\n')
    };
  }
}
