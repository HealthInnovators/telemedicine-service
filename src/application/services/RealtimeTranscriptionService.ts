import { SpeechToTextAdapter } from '../../infrastructure/adapters/SpeechToTextAdapter';
import { config } from '../../config';

export class RealtimeTranscriptionService {
  private speechToTextAdapter: SpeechToTextAdapter;

  constructor() {
    this.speechToTextAdapter = new SpeechToTextAdapter();
  }

  start(sessionId: string) {
    this.speechToTextAdapter.start(sessionId, (chunk) => {
      const url = `${config.app.url}/telemed/transcript`;
      fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ sessionId, chunk }),
      }).catch(e => console.error('Failed to send transcript chunk', e));
    });
  }
}
