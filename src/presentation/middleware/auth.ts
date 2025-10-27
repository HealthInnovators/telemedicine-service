import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { MiddlewareHandler } from 'hono';
import { config } from '../../config';

let jwks: ReturnType<typeof createRemoteJWKSet> | undefined;
if (config.auth.jwksUrl) {
  try {
    jwks = createRemoteJWKSet(new URL(config.auth.jwksUrl));
  } catch {
    jwks = undefined;
  }
}

export const hasRole = (payload: any, role: string, clientId?: string): boolean => {
  const realm = payload?.realm_access?.roles as string[] | undefined;
  if (realm?.includes(role)) return true;
  const ra = payload?.resource_access || {};
  if (clientId && Array.isArray(ra?.[clientId]?.roles) && ra[clientId].roles.includes(role)) return true;
  // Common alt claim
  const roles = (payload?.roles as string[]) || [];
  return roles.includes(role);
};

export const authMiddleware = (): MiddlewareHandler => {
  const mock = !jwks;
  return async (c, next) => {
    const auth = c.req.header('authorization') || '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : undefined;

    if (mock) {
      // In mock mode, accept missing/invalid tokens for local dev
      c.set('user', token ? { sub: 'dev', preferred_username: 'dev', token } : { sub: 'anon' });
      return next();
    }

    if (!token) return c.json({ error: 'Unauthorized' }, 401);

    try {
      const res = await jwtVerify(token, jwks!, {
        algorithms: ['RS256']
      });
      c.set('user', res.payload as any);
      await next();
    } catch (e: any) {
      return c.json({ error: 'Invalid token', detail: e?.message }, 401);
    }
  };
};
