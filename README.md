# Telemedicine Service

## Stack
- HonoJS
- LiveKit Server SDK
- TypeScript
- PostgreSQL, Redis, DigitalOcean Spaces (adapters stubbed)
- AI-CDS via adapter

## Setup
1. Copy `.env.example` to `.env` and set values.
2. Install deps: `npm i`.
3. Dev: `npm run dev`.

## API
- POST `/telemed/session/start` { appointmentId, doctorId, patientId }
- POST `/telemed/session/end` { sessionId, transcript? }
- POST `/telemed/soapnote` { sessionId, transcript }

## Notes
Adapters are stubs to enable local run. Replace implementations to integrate Keycloak, Consent, FHIR, and FileNest.
