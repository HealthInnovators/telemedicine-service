import { TranscriptChunk } from '../../domain/models/Transcript';

export class SpeechToTextAdapter {
  start(sessionId: string, onTranscript: (chunk: TranscriptChunk) => void) {
    const interval = setInterval(() => {
      const chunk: TranscriptChunk = {
        ts: new Date().toISOString(),
        speaker: Math.random() > 0.5 ? 'doctor' : 'patient',
        text: 'This is a dummy transcript chunk.',
      };
      onTranscript(chunk);
    }, 5000);

    return {
      stop: () => clearInterval(interval),
    };
  }
}
