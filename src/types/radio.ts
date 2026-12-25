export type AppTab = 'radio' | 'chat' | 'pairing' | 'security' | 'android';

export type VoiceMode = 'ptt' | 'duplex';

export type ConnectionPhase =
  | 'idle'
  | 'gathering'
  | 'awaiting_answer'
  | 'connecting'
  | 'connected'
  | 'disconnected'
  | 'error';

export type AudioQualityPreset = 'narrow' | 'standard' | 'wide';

export interface RadioChannel {
  id: number;
  code: string;
  label: string;
  frequencyMhz: string;
  description: string;
}

export const RADIO_CHANNELS: RadioChannel[] = [
  { id: 1, code: 'CH-01', label: 'Primary', frequencyMhz: '446.006', description: 'General field coordination' },
  { id: 2, code: 'CH-02', label: 'Logistics', frequencyMhz: '446.019', description: 'Supplies and routing' },
  { id: 3, code: 'CH-03', label: 'Base', frequencyMhz: '446.031', description: 'Station check-ins' },
  { id: 4, code: 'CH-04', label: 'Scout', frequencyMhz: '446.044', description: 'Mobile team updates' },
  { id: 5, code: 'CH-05', label: 'Relay', frequencyMhz: '446.056', description: 'Direct backup link' },
  { id: 6, code: 'CH-06', label: 'Medical', frequencyMhz: '446.069', description: 'Priority health channel' },
  { id: 7, code: 'CH-07', label: 'Camp', frequencyMhz: '446.081', description: 'Evening group chat' },
  { id: 8, code: 'CH-08', label: 'Quiet', frequencyMhz: '446.094', description: 'Low-traffic standby' },
];

export interface AudioSettings {
  mode: VoiceMode;
  quality: AudioQualityPreset;
  rogerBeep: boolean;
  pttClick: boolean;
  haptics: boolean;
  noiseSuppression: boolean;
  echoCancellation: boolean;
  autoGainControl: boolean;
  frameEncryption: boolean;
  usePublicStun: boolean;
}

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  mode: 'ptt',
  quality: 'standard',
  rogerBeep: true,
  pttClick: true,
  haptics: true,
  noiseSuppression: true,
  echoCancellation: true,
  autoGainControl: true,
  frameEncryption: true,
  usePublicStun: true,
};

export interface EncryptedEnvelope {
  v: 1;
  iv: string;
  ct: string;
  ts: number;
}

export interface ChatMessage {
  id: string;
  sender: 'local' | 'remote';
  senderName: string;
  channelId: number;
  text: string;
  timestamp: number;
  verified: boolean;
  envelope: EncryptedEnvelope;
  delivery: 'encrypted_local' | 'sent' | 'received' | 'error';
}

export interface SessionCryptoInfo {
  localPublicFingerprint: string;
  remotePublicFingerprint: string | null;
  safetyCode: string | null;
  safetyWords: string[] | null;
  cipherSuite: string;
  voiceCipher: string;
  keyEstablishedAt: number | null;
  messagesEncrypted: number;
  messagesDecrypted: number;
  verifiedByUser: boolean;
  frameCipherActive: boolean;
  frameCipherSupported: boolean;
}

export interface ConnectionStats {
  rttMs: number | null;
  jitterMs: number | null;
  packetLossPct: number | null;
  localCandidateType: string | null;
  remoteCandidateType: string | null;
  bytesSent: number;
  bytesReceived: number;
  audioCodec: string | null;
}

export interface SignalPacket {
  t: 'offer' | 'answer';
  v: 1;
  sid: string;
  name: string;
  ch: number;
  pub: string;
  sdp: string;
}

export interface LocalTabPeer {
  sessionId: string;
  name: string;
  channelId: number;
  lastSeen: number;
}

export interface StoredPreferences {
  callsign: string;
  channelId: number;
  theme: 'dark' | 'light';
  audio: AudioSettings;
}
