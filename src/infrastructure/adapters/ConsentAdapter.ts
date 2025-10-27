import { config } from '../../config';

export class ConsentAdapter {
  async verify(patientId: string, appointmentId: string): Promise<boolean> {
    if (!config.consent.url) return true; // default to true if not configured
    const url = `${config.consent.url}/consent/verify?patientId=${patientId}&appointmentId=${appointmentId}`;
    const res = await fetch(url);
    if (!res.ok) return false;
    const body = await res.json();
    return body.verified || false;
  }
}
