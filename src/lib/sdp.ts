import type { SignalPacket } from '../types/radio';

const SIGNAL_PREFIX = 'FW1:';

/**
 * Tunes WebRTC SDP for minimal walkie-talkie voice latency using Opus:
 * - 10ms / 20ms packetization (ptime/minptime)
 * - In-band FEC for packet loss resilience
 * - DTX (discontinuous transmission) to conserve Android battery during silence
 * - Explicit target average bitrate
 */
export function tuneOpusSdp(
  sdp: string,
  bitrateKbps: number,
  ptimeMs: number
): string {
  const lines = sdp.split(/\r?\n/);
  const opusPtMatch = sdp.match(/a=rtpmap:(\d+)\s+opus\/48000/i);
  if (!opusPtMatch) return sdp;
  const opusPt = opusPtMatch[1];
  const maxBitrate = bitrateKbps * 1000;
  const fmtpTarget = `a=fmtp:${opusPt}`;

  let foundFmtp = false;
  const updated: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith(fmtpTarget)) {
      foundFmtp = true;
      const base = line.replace(/\s*$/g, '');
      const params: Record<string, string> = {};
      const spaceIdx = base.indexOf(' ');
      if (spaceIdx > -1) {
        const kvPairs = base.slice(spaceIdx + 1).split(';');
        for (const pair of kvPairs) {
          const [k, v] = pair.trim().split('=');
          if (k && v !== undefined) params[k] = v;
        }
      }
      params['minptime'] = String(ptimeMs);
      params['useinbandfec'] = '1';
      params['usedtx'] = '1';
      params['stereo'] = '0';
      params['sprop-stereo'] = '0';
      params['maxaveragebitrate'] = String(maxBitrate);
      const serialized = Object.entries(params)
        .map(([k, v]) => `${k}=${v}`)
        .join(';');
      updated.push(`${fmtpTarget} ${serialized}`);
      updated.push(`a=ptime:${ptimeMs}`);
      updated.push(`a=maxptime:${Math.max(20, ptimeMs * 2)}`);
      continue;
    }
    if (line.startsWith('a=ptime:') || line.startsWith('a=maxptime:')) {
      continue;
    }
    updated.push(line);
    if (!foundFmtp && line.startsWith(`a=rtpmap:${opusPt} `)) {
      foundFmtp = true;
      updated.push(
        `${fmtpTarget} minptime=${ptimeMs};useinbandfec=1;usedtx=1;stereo=0;sprop-stereo=0;maxaveragebitrate=${maxBitrate}`
      );
      updated.push(`a=ptime:${ptimeMs}`);
      updated.push(`a=maxptime:${Math.max(20, ptimeMs * 2)}`);
    }
  }

  return updated.join('\r\n');
}

export function encodeSignalPacket(packet: SignalPacket): string {
  const json = JSON.stringify(packet);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const b64url = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${SIGNAL_PREFIX}${b64url}`;
}

export function decodeSignalPacket(raw: string): SignalPacket {
  const cleaned = raw.trim().replace(/\s+/g, '');
  if (!cleaned.startsWith(SIGNAL_PREFIX)) {
    throw new Error('Invite code must start with FW1:');
  }
  const b64url = cleaned.slice(SIGNAL_PREFIX.length);
  const padLen = (4 - (b64url.length % 4)) % 4;
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(padLen);
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const parsed = JSON.parse(new TextDecoder().decode(bytes)) as Partial<SignalPacket>;
  if (
    parsed.v !== 1 ||
    (parsed.t !== 'offer' && parsed.t !== 'answer') ||
    typeof parsed.sdp !== 'string' ||
    typeof parsed.pub !== 'string' ||
    typeof parsed.sid !== 'string'
  ) {
    throw new Error('Invalid or corrupted pairing code.');
  }
  return parsed as SignalPacket;
}

export async function waitForIceGathering(
  pc: RTCPeerConnection,
  timeoutMs = 2200
): Promise<void> {
  if (pc.iceGatheringState === 'complete') return;
  await new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      pc.removeEventListener('icegatheringstatechange', onState);
      pc.removeEventListener('icecandidate', onCand);
      clearTimeout(timer);
      resolve();
    };
    const onState = () => {
      if (pc.iceGatheringState === 'complete') finish();
    };
    const onCand = (ev: RTCPeerConnectionIceEvent) => {
      if (!ev.candidate) finish();
    };
    const timer = setTimeout(finish, timeoutMs);
    pc.addEventListener('icegatheringstatechange', onState);
    pc.addEventListener('icecandidate', onCand);
  });
}

export function extractShareableUrl(code: string): string {
  const url = new URL(window.location.href);
  url.hash = `pair=${encodeURIComponent(code)}`;
  return url.toString();
}

export function readPairingCodeFromHash(): string | null {
  if (typeof window === 'undefined') return null;
  const hash = window.location.hash;
  if (!hash.includes('pair=')) return null;
  const match = hash.match(/pair=([^&]+)/);
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return null;
  }
}
