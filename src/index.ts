import { app } from './api/index.js';
import { serve } from '@hono/node-server';
import { config } from './config';
import { startTranscriptWS } from './ws/transcript';

serve({ fetch: app.fetch, port: config.port });
startTranscriptWS(config.port + 1);
