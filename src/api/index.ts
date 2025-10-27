import { Hono } from 'hono';
import telemed from '../routes/telemed';
import { authMiddleware } from '../presentation/middleware/auth';

export const app = new Hono();
app.use('/telemed/*', authMiddleware());
app.route('/telemed', telemed);
app.onError((err, c) => {
  console.error('Unhandled error:', err);
  return c.json({ error: err.message }, 500);
});
