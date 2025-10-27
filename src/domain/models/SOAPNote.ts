export interface SOAPNote {
  id: string;
  sessionId: string;
  subject: string;
  objective: string;
  assessment: string;
  plan: string;
  fhir: {
    clinicalImpression?: any;
    diagnosticReport?: any;
    medicationRequest?: any[];
  };
  createdAt: string;
}
