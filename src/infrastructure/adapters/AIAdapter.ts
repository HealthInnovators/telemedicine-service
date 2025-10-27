import { SOAPNote } from '../../domain/models/SOAPNote';
import { v4 as uuidv4 } from 'uuid';
import { config } from '../../config';
import { createParser } from 'eventsource-parser';

export class AIAdapter {
  private buildHeaders(extra?: Record<string, string>) {
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (config.ai.apiKey) {
      headers['x-api-key'] = config.ai.apiKey;
      headers['authorization'] = `Bearer ${config.ai.apiKey}`;
    }
    return { ...(headers as any), ...(extra || {}) } as Record<string, string>;
  }
  private async retrieveContext(sessionId: string, transcript: string[], k = 5): Promise<string[]> {
    if (!config.ai.url) return [];
    try {
      const query = transcript.slice(-10).join('\n');
      const res = await fetch(`${config.ai.url}/retriever/search`, {
        method: 'POST', headers: this.buildHeaders(),
        body: JSON.stringify({ sessionId, query, k, source: 'txtai' })
      });
      const j = await res.json();
      return (j.results as string[]) || [];
    } catch {
      return [];
    }
  }
  async suggestNextQuestions(sessionId: string, transcript: string[]): Promise<string[]> {
    if (!config.ai.url) {
      return [
        'Ask onset, duration, and severity.',
        'Ask associated symptoms and red flags.'
      ];
    }
    // Non-streaming fallback via REST if your AI service supports it
    const res = await fetch(`${config.ai.url}/suggest`, {
      method: 'POST', headers: this.buildHeaders(),
      body: JSON.stringify({ sessionId, transcript })
    });
    const j = await res.json();
    return j.suggestions ?? [];
  }

  async suggestNextQuestionsStream(sessionId: string, transcript: string[], onDelta: (delta: string) => void): Promise<void> {
    if (!config.ai.url) {
      const demo = ['Ask onset, duration, and severity.', 'Ask associated symptoms and red flags.'];
      for (const s of demo) { onDelta(s + '\n'); }
      return;
    }
    const context = await this.retrieveContext(sessionId, transcript);
    const res = await fetch(`${config.ai.url}/suggest/stream`, {
      method: 'POST', headers: this.buildHeaders(),
      body: JSON.stringify({ sessionId, transcript, context, engine: 'smolagents+txtai' })
    });
    if (!res.ok || !res.body) throw new Error('AI stream failed');
    const reader = res.body.getReader();
    const parser = (createParser as any)((event: any) => {
      if (event?.type === 'event') {
        const data = event.data;
        if (data && data !== '[DONE]') onDelta(data);
      }
    });
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const str = new TextDecoder().decode(value);
      parser.feed(str);
    }
  }

  async generateSOAPStream(sessionId: string, transcript: string[], onDelta: (delta: string) => void): Promise<void> {
    if (!config.ai.url) {
      const draft = [
        'S: Patient reports ...',
        'O: Vitals ...',
        'A: Likely ...',
        'P: Prescribe ...'
      ];
      for (const s of draft) onDelta(s + '\n');
      return;
    }
    const context = await this.retrieveContext(sessionId, transcript, 8);
    const res = await fetch(`${config.ai.url}/soap/stream`, {
      method: 'POST', headers: this.buildHeaders(),
      body: JSON.stringify({ sessionId, transcript, context, engine: 'smolagents+txtai' })
    });
    if (!res.ok || !res.body) throw new Error('AI SOAP stream failed');
    const reader = res.body.getReader();
    const parser = (createParser as any)((event: any) => {
      if (event?.type === 'event') {
        const data = event.data;
        if (data && data !== '[DONE]') onDelta(data);
      }
    });
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const str = new TextDecoder().decode(value);
      parser.feed(str);
    }
  }

  async generateSOAP(sessionId: string, transcript: string[]): Promise<SOAPNote> {
    const now = new Date().toISOString();
    return {
      id: uuidv4(),
      sessionId,
      subject: transcript.slice(0, 3).join(' '),
      objective: '',
      assessment: 'Preliminary assessment.',
      plan: 'Follow-up labs as indicated.',
      fhir: {},
      createdAt: now
    };
  }
}
