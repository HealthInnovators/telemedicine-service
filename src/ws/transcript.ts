import { WebSocketServer } from 'ws';
import { TranscriptService } from '../application/services/TranscriptService';
import { AIAdapter } from '../infrastructure/adapters/AIAdapter';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { config } from '../config';
import { ConsentAdapter } from '../infrastructure/adapters/ConsentAdapter';
import { hasRole } from '../presentation/middleware/auth';

export const startTranscriptWS = (port: number) => {
  const wss = new WebSocketServer({ port, path: '/telemed/transcript' });
  const transcript = new TranscriptService();
  const ai = new AIAdapter();
  const consent = new ConsentAdapter();
  const mockAuth = !config.auth.jwksUrl;
  const jwks = !mockAuth ? createRemoteJWKSet(new URL(config.auth.jwksUrl)) : undefined;

  wss.on('connection', (ws: any, req: any) => {
    const url = new URL(req.url || '', `http://${req.headers.host}`);
    const sessionId = url.searchParams.get('sessionId') || 'unknown';
    const role = (url.searchParams.get('role') || 'system') as any;
    const appointmentId = url.searchParams.get('appointmentId') || '';
    const patientId = url.searchParams.get('patientId') || '';

    // AuthZ: Verify JWT
    const auth = (req.headers['authorization'] as string) || '';
    const bearer = auth.startsWith('Bearer ') ? auth.slice(7) : (url.searchParams.get('token') || '');
    if (!mockAuth) {
      if (!bearer) {
        try { ws.close(4401, 'Unauthorized'); } catch {}
        return;
      }
      jwtVerify(bearer, jwks!, { algorithms: ['RS256'] }).then(async ({ payload }) => {
        // Consent check (requires appointmentId & patientId in query)
        if (!(await consent.verify(patientId, appointmentId))) {
          try { ws.close(4403, 'ConsentRequired'); } catch {}
          return;
        }
        // Role check: allow only doctor or patient role depending on query param
        const clientId = config.auth.clientId || undefined;
        const want = String(role);
        const ok = want === 'doctor' ? hasRole(payload, 'doctor', clientId) : want === 'patient' ? hasRole(payload, 'patient', clientId) : false;
        if (!ok) {
          try { ws.close(4403, 'ForbiddenRole'); } catch {}
          return;
        }
        // proceed with connection; attach basic identity echo
        ws.send(JSON.stringify({ type: 'auth', sub: payload.sub }));
      }).catch(() => {
        try { ws.close(4401, 'Unauthorized'); } catch {}
        return;
      });
    }

    // Backpressure: debounce messages and disallow concurrent AI requests
    const debounceMs = 400;
    let timer: any = null;
    let inFlight = false;
    let pending = false;
    let lastCall = 0;
    const minIntervalMs = 600; // extra guard to avoid hammering AI service

    const trigger = async () => {
      if (inFlight) { pending = true; return; }
      const now = Date.now();
      if (now - lastCall < minIntervalMs) {
        const wait = minIntervalMs - (now - lastCall);
        timer && clearTimeout(timer);
        timer = setTimeout(trigger, wait);
        return;
      }
      inFlight = true; lastCall = now;
      try {
        const lines = (await transcript.get(sessionId))?.chunks.map((c) => `${c.speaker}: ${c.text}`) || [];
        await ai.suggestNextQuestionsStream(sessionId, lines, (delta) => {
          try { ws.send(JSON.stringify({ type: 'suggestion_delta', delta })); } catch {}
        });
        ws.send(JSON.stringify({ type: 'suggestions_done' }));
      } catch (e: any) {
        ws.send(JSON.stringify({ type: 'error', error: e?.message || 'stream_failed' }));
      } finally {
        inFlight = false;
        if (pending) { pending = false; timer = setTimeout(trigger, debounceMs); }
      }
    };

    ws.on('message', async (msg: any) => {
      try {
        const data = JSON.parse(msg.toString());
        const text: string = data.text ?? '';
        const ts = Date.now();
        await transcript.append(sessionId, { ts, speaker: role, text });
        if (!text.trim()) return;
        timer && clearTimeout(timer);
        timer = setTimeout(trigger, debounceMs);
      } catch (e: any) {
        ws.send(JSON.stringify({ type: 'error', error: e?.message || 'bad_message' }));
      }
    });

    ws.send(JSON.stringify({ type: 'ready', sessionId }));
  });

  return wss;
};
