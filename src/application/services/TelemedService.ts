import { v4 as uuidv4 } from 'uuid';
import { TeleSession } from '../../domain/models/TeleSession';
import { LiveKitAdapter } from '../../infrastructure/adapters/LiveKitAdapter';
import { ConsentAdapter } from '../../infrastructure/adapters/ConsentAdapter';
import { Store, MemoryStore, createPgPool, PgJSONStore } from '../../infrastructure/adapters/DB';
import { config } from '../../config';
import { RealtimeTranscriptionService } from './RealtimeTranscriptionService';

export class TelemedService {
  private sessions: Store<TeleSession>;
  private livekit: LiveKitAdapter;
  private consent: ConsentAdapter;
  private transcription: RealtimeTranscriptionService;
  constructor(opts?: { store?: Store<TeleSession>; livekit?: LiveKitAdapter; consent?: ConsentAdapter, transcription?: RealtimeTranscriptionService }) {
    const pool = createPgPool(config.db.url);
    this.sessions = opts?.store || (pool ? new PgJSONStore<TeleSession>(pool, 'tele_sessions') : new MemoryStore<TeleSession>());
    this.livekit = opts?.livekit || new LiveKitAdapter();
    this.consent = opts?.consent || new ConsentAdapter();
    this.transcription = opts?.transcription || new RealtimeTranscriptionService();
  }
  async startSession(appointmentId: string, doctorId: string, patientId: string) {
    const ok = await this.consent.verify(patientId, appointmentId);
    if (!ok) throw new Error('Consent not valid');
    const { roomName, doctorToken, patientToken } = await this.livekit.createRoomAndTokens(appointmentId);
    const recordingId = await this.livekit.startRecording(roomName);
    const id = uuidv4();
    const session: TeleSession = { id, appointmentId, roomName, doctorId, patientId, status: 'active', startedAt: new Date().toISOString(), recordingId };
    await this.sessions.set(id, session);
    this.transcription.start(id);
    return { session, tokens: { doctorToken, patientToken } };
  }
  async endSession(sessionId: string) {
    const existing = await this.sessions.get(sessionId);
    if (!existing) throw new Error('Not found');
    await this.livekit.endRoom(existing.roomName);
    if (existing.recordingId) {
      await this.livekit.stopRecording(existing.recordingId);
    }
    existing.status = 'ended';
    existing.endedAt = new Date().toISOString();
    await this.sessions.set(sessionId, existing);
    return existing;
  }
  async getRecording(sessionId: string) {
    const existing = await this.sessions.get(sessionId);
    if (!existing || !existing.recordingId) throw new Error('Not found');
    return this.livekit.getRecordingUrl(existing.recordingId);
  }
  async setSoapNote(sessionId: string, noteId: string) {
    const existing = await this.sessions.get(sessionId);
    if (!existing) throw new Error('Not found');
    existing.soapNoteId = noteId;
    await this.sessions.set(sessionId, existing);
    return existing;
  }
  async getTokensForSession(sessionId: string) {
    const existing = await this.sessions.get(sessionId);
    if (!existing) throw new Error('Not found');
    return this.livekit.createJoinTokens(existing.roomName, existing.doctorId, existing.patientId);
  }

  async getSession(sessionId: string) {
    return this.sessions.get(sessionId);
  }
}
