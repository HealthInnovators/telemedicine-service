import { v4 as uuidv4 } from 'uuid';
import { config } from '../../config';
import { RoomServiceClient, AccessToken, EgressClient, EncodedFileType } from 'livekit-server-sdk';

export type JoinTokens = { doctorToken: string; patientToken: string; roomName: string };

export class LiveKitAdapter {
  private roomClient?: RoomServiceClient;
  private egressClient?: EgressClient;
  private mock: boolean;
  constructor() {
    this.mock = !config.livekit.url || config.livekit.url.startsWith('mock:');
    if (!this.mock) {
      this.roomClient = new RoomServiceClient(config.livekit.url, config.livekit.apiKey, config.livekit.apiSecret);
      this.egressClient = new EgressClient(config.livekit.url, config.livekit.apiKey, config.livekit.apiSecret);
    }
  }
  async createRoomAndTokens(appointmentId: string): Promise<JoinTokens> {
    const roomName = `appt-${appointmentId}-${uuidv4().slice(0, 8)}`;
    if (!this.mock) {
      await this.roomClient!.createRoom({ name: roomName });
      const dt = new AccessToken(config.livekit.apiKey, config.livekit.apiSecret, { identity: `doctor-${uuidv4()}` });
      (dt as any).addGrant?.({ roomJoin: true, room: roomName });
      const pt = new AccessToken(config.livekit.apiKey, config.livekit.apiSecret, { identity: `patient-${uuidv4()}` });
      (pt as any).addGrant?.({ roomJoin: true, room: roomName });
      const doctorToken = await Promise.resolve((dt as any).toJwt?.() ?? (dt as any).toJwtAsync?.());
      const patientToken = await Promise.resolve((pt as any).toJwt?.() ?? (pt as any).toJwtAsync?.());
      return { doctorToken, patientToken, roomName } as any;
    }
    // mock tokens for local dev
    const doctorToken = `mock-doctor.${roomName}.${uuidv4()}`;
    const patientToken = `mock-patient.${roomName}.${uuidv4()}`;
    return { doctorToken, patientToken, roomName };
  }

  async startRecording(roomName: string): Promise<string> {
    if (this.mock || !this.egressClient) return `mock-egress-${uuidv4()}`;
    const egress = await this.egressClient.startRoomCompositeEgress(roomName, {
      fileType: EncodedFileType.MP4,
      s3: {
        accessKey: config.livekit.s3.accessKey,
        secret: config.livekit.s3.secret,
        bucket: config.livekit.s3.bucket,
        region: config.livekit.s3.region,
        endpoint: config.livekit.s3.endpoint,
      }
    });
    return egress.egressId;
  }

  async stopRecording(egressId: string): Promise<void> {
    if (this.mock || !this.egressClient) return;
    await this.egressClient.stopEgress(egressId);
  }

  async getRecordingUrl(egressId: string): Promise<string> {
    if (this.mock || !this.egressClient) return `https://mock.storage.com/${egressId}.mp4`;
    const egress = await this.egressClient.listEgress({ egressId });
    return egress[0]?.file?.location || '';
  }

  async createJoinTokens(roomName: string, doctorId: string, patientId: string): Promise<JoinTokens> {
    if (!this.mock) {
      if (!this.client) {
        const { AccessToken } = await import('livekit-server-sdk');
        (this as any)._AccessToken = AccessToken;
      }
      const AT = (this as any)._AccessToken;
      const dt = new AT(config.livekit.apiKey, config.livekit.apiSecret, { identity: doctorId });
      (dt as any).addGrant?.({ roomJoin: true, room: roomName });
      const pt = new AT(config.livekit.apiKey, config.livekit.apiSecret, { identity: patientId });
      (pt as any).addGrant?.({ roomJoin: true, room: roomName });
      const doctorToken = await Promise.resolve((dt as any).toJwt?.() ?? (dt as any).toJwtAsync?.());
      const patientToken = await Promise.resolve((pt as any).toJwt?.() ?? (pt as any).toJwtAsync?.());
      return { doctorToken, patientToken, roomName } as any;
    }
    // mock tokens for local dev
    const doctorToken = `mock-doctor.${roomName}.${uuidv4()}`;
    const patientToken = `mock-patient.${roomName}.${uuidv4()}`;
    return { doctorToken, patientToken, roomName };
  }

  async endRoom(roomName: string) {
    if (!this.mock) {
      if (!this.client) return;
      await this.client.deleteRoom(roomName);
    }
  }
}
