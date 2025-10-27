import { Hono } from 'hono';
import { z } from 'zod';
import { TelemedService } from '../application/services/TelemedService';
import { SoapService } from '../application/services/SoapService';
import { TranscriptService } from '../application/services/TranscriptService';
import { AIAdapter } from '../infrastructure/adapters/AIAdapter';
import { hasRole } from '../presentation/middleware/auth';
import { config } from '../config';
import logger from '../infrastructure/logger';

const router = new Hono();
const tele = new TelemedService();
const soap = new SoapService();

router.post('/session/create', async c => {
  const user: any = (c as any).get('user');
  const clientId = config.auth.clientId || undefined;
  if (!user || !hasRole(user, 'doctor', clientId)) return c.json({ error: 'ForbiddenRole' }, 403);
  const body = await c.req.json();
  const schema = z.object({ appointmentId: z.string(), doctorId: z.string(), patientId: z.string() });
  const { appointmentId, doctorId, patientId } = schema.parse(body);
  const res = await tele.startSession(appointmentId, doctorId, patientId);
  return c.json(res);
});

router.post('/session/end', async c => {
  const user: any = (c as any).get('user');
  const clientId = config.auth.clientId || undefined;
  const allow = user && (hasRole(user, 'doctor', clientId) || hasRole(user, 'patient', clientId));
  if (!allow) return c.json({ error: 'ForbiddenRole' }, 403);
  const body = await c.req.json();
  const schema = z.object({ sessionId: z.string(), transcript: z.array(z.string()).optional() });
  const { sessionId, transcript } = schema.parse(body);
  const ended = await tele.endSession(sessionId);
  let note;
  if (transcript && transcript.length) {
    note = await soap.generate(sessionId, transcript);
    await tele.setSoapNote(sessionId, note.id);
  }
  const withSoap = note ? { ...ended, soapNoteId: note.id } : ended;
  return c.json({ session: withSoap, note });
});

router.post('/soapnote', async c => {
  const user: any = (c as any).get('user');
  const clientId = config.auth.clientId || undefined;
  if (!user || !hasRole(user, 'doctor', clientId)) return c.json({ error: 'ForbiddenRole' }, 403);
  const body = await c.req.json();
  const schema = z.object({ sessionId: z.string(), transcript: z.array(z.string()) });
  const { sessionId, transcript } = schema.parse(body);
  const note = await soap.generate(sessionId, transcript);
  return c.json(note);
});

router.post('/session/create', c => c.json({ message: 'Not Implemented' }, 501));
router.get('/session/:id', async c => {
  const user: any = (c as any).get('user');
  const clientId = config.auth.clientId || undefined;
  const allow = user && (hasRole(user, 'doctor', clientId) || hasRole(user, 'patient', clientId));
  if (!allow) return c.json({ error: 'ForbiddenRole' }, 403);
  const id = c.req.param('id');
  const session = await tele.getSession(id);
  if (!session) return c.json({ error: 'NotFound' }, 404);
  const tokens = await tele.getTokensForSession(id);
  return c.json({ session, tokens });
});
import { TranscriptService } from '../application/services/TranscriptService';

const transcriptService = new TranscriptService();
router.post('/transcript', async c => {
  const body = await c.req.json();
  const schema = z.object({
    sessionId: z.string(),
    chunk: z.object({
      ts: z.string(),
      speaker: z.string(),
      text: z.string(),
    }),
  });
  const { sessionId, chunk } = schema.parse(body);
  await transcriptService.append(sessionId, chunk);
  return c.json({ success: true });
});
router.post('/soap/generate', async c => {
  const body = await c.req.json();
  const schema = z.object({ sessionId: z.string(), transcript: z.array(z.string()).default([]) });
  const { sessionId, transcript } = schema.parse(body);
  const user: any = (c as any).get('user');
  if (!user) return c.json({ error: 'Unauthorized' }, 401);
  const clientId = config.auth.clientId || undefined;
  if (!hasRole(user, 'doctor', clientId)) return c.json({ error: 'ForbiddenRole' }, 403);

  const ai = new AIAdapter();
  let draft = '';
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const encoder = new TextEncoder();
      const write = (s: string) => controller.enqueue(encoder.encode(s));
      // send an initial event
      write(`event: ready\n` + `data: ${JSON.stringify({ sessionId })}\n\n`);
      ai.generateSOAPStream(sessionId, transcript, (delta) => {
        draft += String(delta);
        write(`data: ${JSON.stringify(delta)}\n\n`);
      }).then(() => {
        // persist and publish FHIR
        (async () => {
          const note = await soap.persistFromDraft(sessionId, draft);
          const updated = await tele.setSoapNote(sessionId, note.id);
          write(`event: persisted\n` + `data: ${JSON.stringify(note)}\n\n`);
          write(`event: session_updated\n` + `data: ${JSON.stringify({ sessionId: updated.id, soapNoteId: updated.soapNoteId })}\n\n`);
          write(`data: [DONE]\n\n`);
          controller.close();
        })().catch((e) => {
          write(`event: error\n` + `data: ${JSON.stringify(e?.message || 'persist_failed')}\n\n`);
          controller.close();
        });
      }).catch((e) => {
        write(`event: error\n` + `data: ${JSON.stringify(e?.message || 'stream_failed')}\n\n`);
        controller.close();
      });
    }
  });
  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive'
    }
  });
});
router.get('/recordings/:id', async c => {
  const user: any = (c as any).get('user');
  const clientId = config.auth.clientId || undefined;
  const allow = user && (hasRole(user, 'doctor', clientId) || hasRole(user, 'patient', clientId));
  if (!allow) return c.json({ error: 'ForbiddenRole' }, 403);
  const id = c.req.param('id');
  const url = await tele.getRecording(id);
  if (!url) return c.json({ error: 'NotFound' }, 404);
  return c.json({ url });
});
import logger from '../infrastructure/logger';

// ... (rest of the file is the same)

router.post('/feedback', async c => {
  const user: any = (c as any).get('user');
  const clientId = config.auth.clientId || undefined;
  const allow = user && (hasRole(user, 'doctor', clientId) || hasRole(user, 'patient', clientId));
  if (!allow) return c.json({ error: 'ForbiddenRole' }, 403);
  const body = await c.req.json();
  const schema = z.object({ sessionId: z.string(), feedback: z.string() });
  const { sessionId, feedback } = schema.parse(body);
  logger.info({ sessionId, feedback }, 'Feedback received');
  return c.json({ success: true });
});

export default router;
