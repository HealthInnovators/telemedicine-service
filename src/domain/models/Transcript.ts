export interface TranscriptChunk {
  ts: number;
  speaker: 'doctor' | 'patient' | 'system';
  text: string;
}

export interface Transcript {
  id: string;
  sessionId: string;
  chunks: TranscriptChunk[];
}
