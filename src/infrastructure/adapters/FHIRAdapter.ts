import { SOAPNote } from '../../domain/models/SOAPNote';
import { config } from '../../config';
import opossum from 'opossum';
import logger from '../logger';

type FHIRIdMap = {
  clinicalImpressionId?: string;
  diagnosticReportId?: string;
  medicationRequestIds?: string[];
  documentReferenceId?: string;
};

export class FHIRAdapter {
  private fhirUrl = config.fhir.url;
  private circuit: opossum;

  constructor() {
    this.circuit = opossum(this.postResourceDirect.bind(this), {
      timeout: 30000, // 30 seconds
      errorThresholdPercentage: 50,
      resetTimeout: 30000 // 30 seconds
    });
  }

  buildResources(note: SOAPNote) {
    const encounterRef = { reference: `Encounter/${note.sessionId}` };
    const subjectRef = { reference: `Patient/${note.sessionId}` }; // replace with real patient ID when available

    const clinicalImpression = {
      resourceType: 'ClinicalImpression',
      status: 'completed',
      description: note.assessment,
      encounter: encounterRef,
      subject: subjectRef,
      date: note.createdAt
    };

    const diagnosticReport = {
      resourceType: 'DiagnosticReport',
      status: 'final',
      code: { text: 'Consultation Summary' },
      conclusion: `${note.subject}\n${note.objective}`.slice(0, 10000),
      encounter: encounterRef,
      subject: subjectRef,
      issued: note.createdAt
    };

    const medicationRequests = this.parseMedications(note.plan).map((m) => ({
      resourceType: 'MedicationRequest',
      status: 'active',
      intent: 'proposal',
      medicationCodeableConcept: { text: m.name },
      subject: subjectRef,
      authoredOn: note.createdAt,
      dosageInstruction: [
        {
          text: m.original,
          timing: m.timing && {
            repeat: {
              frequency: m.timing.frequency,
              period: m.timing.period,
              periodUnit: m.timing.periodUnit
            }
          },
          asNeededBoolean: m.prn || undefined,
          route: m.route ? { text: m.route } : undefined,
          doseAndRate: [
            ...(m.strength
              ? [
                  {
                    doseQuantity: {
                      value: m.strength.value,
                      unit: m.strength.unit,
                      system: 'http://unitsofmeasure.org'
                    }
                  }
                ]
              : []),
            ...(m.dosage
              ? [
                  {
                    doseQuantity: {
                      value: parseFloat(m.dosage.value), // Assuming value is a number or "number-number"
                      unit: m.dosage.unit
                    }
                  }
                ]
              : [])
          ]
        }
      ],
      dispenseRequest: m.durationDays
        ? {
            expectedSupplyDuration: {
              value: m.durationDays,
              unit: 'day'
            }
          }
        : undefined
    }));

    const documentReference = {
      resourceType: 'DocumentReference',
      status: 'current',
      type: { text: 'SOAP Note' },
      subject: subjectRef,
      date: note.createdAt,
      description: 'AI-generated SOAP Note',
      content: [
        { attachment: { contentType: 'application/json', data: Buffer.from(JSON.stringify(note)).toString('base64') } }
      ]
    };

    return { clinicalImpression, diagnosticReport, medicationRequests, documentReference };
  }

  private parseMedications(plan: string): Array<{
    original: string;
    name: string;
    strength?: { value: number; unit: string };
    route?: string;
    prn?: boolean;
    durationDays?: number;
    timing?: { frequency: number; period: number; periodUnit: 'd' | 'h' };
    dosage?: { value: string; unit: string };
  }> {
    const lines = plan.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const out: any[] = [];

    const freqMap: Record<string, { frequency: number; period: number; periodUnit: 'd' | 'h' }> = {
      od: { frequency: 1, period: 1, periodUnit: 'd' },
      qd: { frequency: 1, period: 1, periodUnit: 'd' },
      daily: { frequency: 1, period: 1, periodUnit: 'd' },
      bid: { frequency: 2, period: 1, periodUnit: 'd' },
      tid: { frequency: 3, period: 1, periodUnit: 'd' },
      qid: { frequency: 4, period: 1, periodUnit: 'd' },
      hs: { frequency: 1, period: 1, periodUnit: 'd' }
    };

    for (const original of lines) {
      const lower = original.toLowerCase();
      // name and strength e.g., Paracetamol 500 mg, Azithromycin 250mg, Vitamin D3 60k IU
      const nameMatch = original.match(/^[\-\•\*\s]*([A-Za-z][\w\-\s\/]+?)(?:\s+\d+[^a-zA-Z]|\s+\d+\s*[a-zA-Z]+|\s+)(.*)$/);
      let name = (nameMatch?.[1] || original).trim();
      // strength
      const strMatch = original.match(/(\d+(?:\.\d+)?)\s*(mg|mcg|g|ml|iu|unit[s]?)/i);
      const strength = strMatch ? { value: parseFloat(strMatch[1]), unit: strMatch[2].toLowerCase() } : undefined;

      // dosage e.g., 1 tablet, 2 tabs, 1 puff, 1-2 drops
      const doseMatch = original.match(/(\d+(?:-\d+)?)\s*(tablet|tab|puff|drop)[s]?/i);
      const dosage = doseMatch ? { value: doseMatch[1], unit: doseMatch[2] } : undefined;

      // route keywords
      let route: string | undefined;
      if (/\boral\b|\bpo\b/.test(lower)) route = 'oral';
      else if (/\biv\b/.test(lower)) route = 'IV';
      else if (/\bim\b/.test(lower)) route = 'IM';
      else if (/\bsc\b|subcut/.test(lower)) route = 'subcutaneous';
      else if (/\btopical\b|\bcream\b|\bointment\b/.test(lower)) route = 'topical';
      else if (/\binhale|inhalation/.test(lower)) route = 'inhalation';

      // PRN
      const prn = /\bprn\b|as needed/i.test(original);

      // frequency
      let timing: { frequency: number; period: number; periodUnit: 'd' | 'h' } | undefined;
      const token = (lower.match(/\b(od|qd|daily|bid|tid|qid|hs)\b/) || [])[1];
      if (token && freqMap[token]) timing = freqMap[token];
      // q8h / every 8 hours
      const qh = lower.match(/\bq(\d{1,2})h\b|every\s*(\d{1,2})\s*hour/);
      const hours = qh ? parseInt(qh[1] || qh[2], 10) : undefined;
      if (hours) timing = { frequency: 1, period: hours, periodUnit: 'h' };

      // duration 5 days / for 7 days / x 10 days
      const dur = lower.match(/(for\s*)?(\d{1,3})\s*(day|days|week|weeks)/);
      let durationDays: number | undefined = undefined;
      if (dur) {
        const n = parseInt(dur[2], 10);
        const unit = dur[3].startsWith('week') ? 'week' : 'day';
        durationDays = unit === 'week' ? n * 7 : n;
      }

      out.push({ original, name, strength, route, prn, timing, durationDays, dosage });
    }

    return out;
  }

  private async postResourceDirect(resource: any): Promise<string> {
    if (!this.fhirUrl) return `${resource.resourceType}/mock-${Math.random().toString(36).slice(2, 8)}`;
    const res = await fetch(`${this.fhirUrl}/${resource.resourceType}`, {
      method: 'POST', headers: { 'content-type': 'application/fhir+json' }, body: JSON.stringify(resource)
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(`FHIR publish failed: ${res.status} ${detail}`);
    }
    const j = await res.json();
    return `${resource.resourceType}/${j.id || j.entry?.[0]?.response?.id || 'unknown'}`;
  }

import logger from '../logger';

// ... (rest of the file is the same)

  private async postResource(resource: any): Promise<string> {
    logger.info(`FHIR: publishing ${resource.resourceType}...`);
    try {
      const result = await this.circuit.fire(resource);
      logger.info(`FHIR: published ${result}`);
      return result;
    } catch (e: any) {
      logger.error(`FHIR: publish failed for ${resource.resourceType}: ${e.message}`);
      throw e;
    }
  }

  async publish(note: SOAPNote): Promise<FHIRIdMap> {
    const built = this.buildResources(note);
    const out: FHIRIdMap = {};
    out.clinicalImpressionId = await this.postResource(built.clinicalImpression);
    out.diagnosticReportId = await this.postResource(built.diagnosticReport);
    out.medicationRequestIds = [];
    for (const mr of built.medicationRequests) {
      out.medicationRequestIds.push(await this.postResource(mr));
    }
    out.documentReferenceId = await this.postResource(built.documentReference);
    return out;
  }
}
