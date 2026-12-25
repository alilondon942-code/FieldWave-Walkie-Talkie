import type { EncryptedEnvelope } from '../types/radio';

const WORD_LIST = [
  'amber', 'anchor', 'arch', 'atlas', 'birch', 'bridge', 'cairn', 'cedar',
  'chalk', 'chord', 'cliff', 'clover', 'comet', 'copper', 'coral', 'crest',
  'delta', 'drift', 'dune', 'ember', 'fern', 'fjord', 'flint', 'frost',
  'glade', 'grain', 'grove', 'harbor', 'hazel', 'heath', 'horizon', 'iron',
  'juniper', 'keel', 'lantern', 'larch', 'ledge', 'linden', 'maple', 'marsh',
  'meadow', 'mesa', 'moss', 'north', 'oak', 'orbit', 'osprey', 'peak',
  'pebble', 'pine', 'plover', 'quartz', 'rapid', 'raven', 'reed', 'ridge',
  'river', 'sage', 'shale', 'shoal', 'slate', 'spruce', 'stone', 'summit',
];

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

export function bytesToHex(bytes: Uint8Array, maxBytes?: number): string {
  const slice = maxBytes ? bytes.subarray(0, maxBytes) : bytes;
  return Array.from(slice)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export interface LocalIdentityKeys {
  keyPair: CryptoKeyPair;
  publicKeyB64: string;
  fingerprint: string;
}

export interface DerivedSessionKeys {
  messageKey: CryptoKey;
  voiceKeyRaw: Uint8Array;
  voiceKey: CryptoKey;
  safetyCode: string;
  safetyWords: string[];
  localFingerprint: string;
  remoteFingerprint: string;
  establishedAt: number;
}

export async function generateIdentityKeyPair(): Promise<LocalIdentityKeys> {
  const keyPair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveKey', 'deriveBits']
  );
  const rawPub = new Uint8Array(await crypto.subtle.exportKey('raw', keyPair.publicKey));
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', toArrayBuffer(rawPub)));
  return {
    keyPair,
    publicKeyB64: bytesToBase64(rawPub),
    fingerprint: bytesToHex(hash, 8).toUpperCase().match(/.{1,4}/g)?.join(' ') ?? '',
  };
}

export async function deriveSessionKeys(
  local: LocalIdentityKeys,
  remotePublicKeyB64: string,
  channelSalt: string
): Promise<DerivedSessionKeys> {
  const remoteRaw = base64ToBytes(remotePublicKeyB64);
  const remotePubKey = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(remoteRaw),
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    []
  );

  const remoteHash = new Uint8Array(
    await crypto.subtle.digest('SHA-256', toArrayBuffer(remoteRaw))
  );
  const remoteFingerprint =
    bytesToHex(remoteHash, 8).toUpperCase().match(/.{1,4}/g)?.join(' ') ?? '';

  const sharedBits = await crypto.subtle.deriveBits(
    { name: 'ECDH', public: remotePubKey },
    local.keyPair.privateKey,
    256
  );

  const hkdfBaseKey = await crypto.subtle.importKey('raw', sharedBits, 'HKDF', false, [
    'deriveKey',
    'deriveBits',
  ]);

  const salt = new TextEncoder().encode(`fieldwave-v1:${channelSalt}`);

  const messageKey = await crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: toArrayBuffer(salt),
      info: toArrayBuffer(new TextEncoder().encode('fieldwave-e2ee-messages')),
    },
    hkdfBaseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );

  const voiceBits = await crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: toArrayBuffer(salt),
      info: toArrayBuffer(new TextEncoder().encode('fieldwave-e2ee-voice-frames')),
    },
    hkdfBaseKey,
    256
  );
  const voiceKeyRaw = new Uint8Array(voiceBits);
  const voiceKey = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(voiceKeyRaw),
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );

  // Order-independent SAS verification fingerprint from both raw public keys
  const localRaw = base64ToBytes(local.publicKeyB64);
  const sorted =
    local.publicKeyB64.localeCompare(remotePublicKeyB64) <= 0
      ? [localRaw, remoteRaw]
      : [remoteRaw, localRaw];
  const combined = new Uint8Array(sorted[0].length + sorted[1].length + 2);
  combined.set(sorted[0], 0);
  combined.set(sorted[1], sorted[0].length);
  const sasDigest = new Uint8Array(
    await crypto.subtle.digest('SHA-256', toArrayBuffer(combined))
  );

  const codeInt =
    ((sasDigest[0] << 24) | (sasDigest[1] << 16) | (sasDigest[2] << 8) | sasDigest[3]) >>> 0;
  const safetyCode = String(codeInt % 1000000).padStart(6, '0');
  const safetyWords = [
    WORD_LIST[sasDigest[4] % WORD_LIST.length],
    WORD_LIST[sasDigest[5] % WORD_LIST.length],
    WORD_LIST[sasDigest[6] % WORD_LIST.length],
    WORD_LIST[sasDigest[7] % WORD_LIST.length],
  ];

  return {
    messageKey,
    voiceKeyRaw,
    voiceKey,
    safetyCode,
    safetyWords,
    localFingerprint: local.fingerprint,
    remoteFingerprint,
    establishedAt: Date.now(),
  };
}

export async function encryptPayload<T>(
  key: CryptoKey,
  payload: T
): Promise<EncryptedEnvelope> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = new TextEncoder().encode(JSON.stringify(payload));
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv: toArrayBuffer(iv) }, key, toArrayBuffer(plaintext))
  );
  return {
    v: 1,
    iv: bytesToBase64(iv),
    ct: bytesToBase64(ciphertext),
    ts: Date.now(),
  };
}

export async function decryptPayload<T>(
  key: CryptoKey,
  envelope: EncryptedEnvelope
): Promise<T> {
  const iv = base64ToBytes(envelope.iv);
  const ciphertext = base64ToBytes(envelope.ct);
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(ciphertext)
  );
  return JSON.parse(new TextDecoder().decode(plaintext)) as T;
}

export function envelopePreviewHex(envelope: EncryptedEnvelope): string {
  try {
    const raw = base64ToBytes(envelope.ct);
    const hex = bytesToHex(raw, 12);
    return `${hex}${raw.length > 12 ? '…' : ''} (${raw.length} B)`;
  } catch {
    return `${envelope.ct.slice(0, 18)}…`;
  }
}

export interface CryptoSelfTestResult {
  plaintext: string;
  ivHex: string;
  ciphertextHex: string;
  ciphertextBytes: number;
  decrypted: string;
  safetyCode: string;
  safetyWords: string[];
  elapsedMs: number;
  passed: boolean;
}

export async function runLocalCryptoSelfTest(sampleText: string): Promise<CryptoSelfTestResult> {
  const start = performance.now();
  const alice = await generateIdentityKeyPair();
  const bob = await generateIdentityKeyPair();
  const aliceKeys = await deriveSessionKeys(alice, bob.publicKeyB64, 'self-test');
  const bobKeys = await deriveSessionKeys(bob, alice.publicKeyB64, 'self-test');
  const envelope = await encryptPayload(aliceKeys.messageKey, { text: sampleText, nonce: Date.now() });
  const recovered = await decryptPayload<{ text: string; nonce: number }>(bobKeys.messageKey, envelope);
  const ctBytes = base64ToBytes(envelope.ct);
  const ivBytes = base64ToBytes(envelope.iv);
  const elapsedMs = Math.max(0.1, Number((performance.now() - start).toFixed(1)));
  return {
    plaintext: sampleText,
    ivHex: bytesToHex(ivBytes),
    ciphertextHex: bytesToHex(ctBytes),
    ciphertextBytes: ctBytes.length,
    decrypted: recovered.text,
    safetyCode: aliceKeys.safetyCode,
    safetyWords: aliceKeys.safetyWords,
    elapsedMs,
    passed: recovered.text === sampleText && aliceKeys.safetyCode === bobKeys.safetyCode,
  };
}

export function supportsEncodedAudioStreams(): boolean {
  if (typeof window === 'undefined') return false;
  const proto = window.RTCRtpSender?.prototype as unknown as {
    createEncodedStreams?: () => { readable: ReadableStream; writable: WritableStream };
  };
  return typeof proto?.createEncodedStreams === 'function';
}

// Frame-level AES-GCM encryption for WebRTC Insertable Streams (Chromium / Android WebView)
export function attachFrameEncryptor(
  sender: RTCRtpSender,
  voiceKey: CryptoKey
): boolean {
  const encSender = sender as unknown as {
    createEncodedStreams?: () => { readable: ReadableStream; writable: WritableStream };
  };
  if (typeof encSender.createEncodedStreams !== 'function') return false;
  try {
    const { readable, writable } = encSender.createEncodedStreams();
    let frameCounter = 0;
    const transform = new TransformStream({
      async transform(frame: { data: ArrayBuffer }, controller) {
        const iv = new Uint8Array(12);
        const view = new DataView(iv.buffer);
        view.setUint32(0, 0x46574156); // "FWAV" marker
        view.setUint32(4, frameCounter >>> 0);
        frameCounter = (frameCounter + 1) >>> 0;
        const encrypted = new Uint8Array(
          await crypto.subtle.encrypt(
            { name: 'AES-GCM', iv: toArrayBuffer(iv) },
            voiceKey,
            frame.data
          )
        );
        const out = new Uint8Array(12 + encrypted.byteLength);
        out.set(iv, 0);
        out.set(encrypted, 12);
        frame.data = out.buffer;
        controller.enqueue(frame);
      },
    });
    readable.pipeThrough(transform).pipeTo(writable).catch(() => {});
    return true;
  } catch {
    return false;
  }
}

export function attachFrameDecryptor(
  receiver: RTCRtpReceiver,
  voiceKey: CryptoKey
): boolean {
  const encReceiver = receiver as unknown as {
    createEncodedStreams?: () => { readable: ReadableStream; writable: WritableStream };
  };
  if (typeof encReceiver.createEncodedStreams !== 'function') return false;
  try {
    const { readable, writable } = encReceiver.createEncodedStreams();
    const transform = new TransformStream({
      async transform(frame: { data: ArrayBuffer }, controller) {
        try {
          if (frame.data.byteLength <= 28) {
            return;
          }
          const bytes = new Uint8Array(frame.data);
          const iv = bytes.subarray(0, 12);
          const ct = bytes.subarray(12);
          const decrypted = await crypto.subtle.decrypt(
            { name: 'AES-GCM', iv: toArrayBuffer(iv) },
            voiceKey,
            toArrayBuffer(ct)
          );
          frame.data = decrypted;
          controller.enqueue(frame);
        } catch {
          // Drop malformed or unauthenticated frame silently
        }
      },
    });
    readable.pipeThrough(transform).pipeTo(writable).catch(() => {});
    return true;
  } catch {
    return false;
  }
}
