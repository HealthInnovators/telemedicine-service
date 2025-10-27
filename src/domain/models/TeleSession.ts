export type TeleRole = 'doctor' | 'patient' | 'system';

export interface TeleSession {
  id: string;
  appointmentId: string;
  roomName: string;
  doctorId: string;
  patientId: string;
  status: 'created' | 'active' | 'ended';
  startedAt?: string;
  endedAt?: string;
  soapNoteId?: string;
  recordingId?: string;
}
