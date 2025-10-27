import 'dotenv/config';

export const config = {
  app: {
    url: process.env.APP_URL || 'http://localhost:8787'
  },
  port: parseInt(process.env.PORT || '8787', 10),
  livekit: {
    url: process.env.LIVEKIT_URL || '',
    apiKey: process.env.LIVEKIT_API_KEY || '',
    apiSecret: process.env.LIVEKIT_API_SECRET || '',
    s3: {
      accessKey: process.env.LIVEKIT_S3_ACCESS_KEY || '',
      secret: process.env.LIVEKIT_S3_SECRET || '',
      bucket: process.env.LIVEKIT_S3_BUCKET || '',
      region: process.env.LIVEKIT_S3_REGION || '',
      endpoint: process.env.LIVEKIT_S3_ENDPOINT || ''
    }
  },
  db: {
    url: process.env.DATABASE_URL || ''
  },
  redis: {
    url: process.env.REDIS_URL || ''
  },
  spaces: {
    endpoint: process.env.SPACES_ENDPOINT || '',
    region: process.env.SPACES_REGION || '',
    bucket: process.env.SPACES_BUCKET || '',
    key: process.env.SPACES_KEY || '',
    secret: process.env.SPACES_SECRET || ''
  },
  auth: {
    jwksUrl: process.env.KEYCLOAK_JWKS_URL || '',
    clientId: process.env.KEYCLOAK_CLIENT_ID || ''
  },
  consent: {
    url: process.env.CONSENT_SERVICE_URL || ''
  },
  ai: {
    url: process.env.AI_CDS_URL || '',
    apiKey: process.env.AI_CDS_API_KEY || ''
  },
  fhir: {
    url: process.env.FHIR_SERVER_URL || ''
  }
};
