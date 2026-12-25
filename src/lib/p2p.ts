import { radioAudio, QUALITY_PRESETS } from './audio';
import {
  attachFrameDecryptor,
  attachFrameEncryptor,
  decryptPayload,
  deriveSessionKeys,
  encryptPayload,
  generateIdentityKeyPair,
  supportsEncodedAudioStreams,
  type DerivedSessionKeys,
  type LocalIdentityKeys,
} from './crypto';
import {
  decodeSignalPacket,
  encodeSignalPacket,
  tuneOpusSdp,
  waitForIceGathering,
} from './sdp';
import type {
  AudioSettings,
  ChatMessage,
  ConnectionPhase,
  ConnectionStats,
  EncryptedEnvelope,
  LocalTabPeer,
  SessionCryptoInfo,
  SignalPacket,
} from '../types/radio';

type WireEvent =
  | { kind: 'chat'; id: string; text: string; senderName: string; channelId: number; ts: number }
  | { kind: 'ptt'; active: boolean; senderName: string; ts: number }
  | { kind: 'channel'; channelId: number; ts: number }
  | { kind: 'ping'; ts: number };

interface BroadcastSignalMessage {
  type: 'presence' | 'direct_offer' | 'direct_answer';
  fromSessionId: string;
  targetSessionId?: string;
  name?: string;
  channelId?: number;
  packet?: string;
}

export interface PeerCallbacks {
  onPhaseChange: (phase: ConnectionPhase, detail?: string) => void;
  onRemotePeerChange: (peer: { name: string; channelId: number; sessionId: string } | null) => void;
  onCryptoUpdate: (info: SessionCryptoInfo) => void;
  onMessageReceived: (msg: ChatMessage) => void;
  onRemoteTalkingChange: (talking: boolean) => void;
  onRemoteStream: (stream: MediaStream | null) => void;
  onStatsUpdate: (stats: ConnectionStats) => void;
  onLocalTabPeersChange: (peers: LocalTabPeer[]) => void;
  onError: (message: string) => void;
}

const BROADCAST_CHANNEL_NAME = 'fieldwave-serverless-signal-v1';

export class FieldWavePeer {
  public readonly sessionId: string;
  private callsign: string;
  private channelId: number;
  private settings: AudioSettings;
  private callbacks: PeerCallbacks;

  private pc: RTCPeerConnection | null = null;
  private dataChannel: RTCDataChannel | null = null;
  private localIdentity: LocalIdentityKeys | null = null;
  private derivedKeys: DerivedSessionKeys | null = null;
  private remotePeer: { name: string; channelId: number; sessionId: string } | null = null;

  private bc: BroadcastChannel | null = null;
  private presenceTimer: number | null = null;
  private statsTimer: number | null = null;
  private localPeers = new Map<string, LocalTabPeer>();

  private messagesEncrypted = 0;
  private messagesDecrypted = 0;
  private verifiedByUser = false;
  private frameCipherActive = false;
  private frameCipherSupported = supportsEncodedAudioStreams();
  private seenMessageIds = new Set<string>();
  private lastBytesSent = 0;
  private lastBytesReceived = 0;

  constructor(
    callsign: string,
    channelId: number,
    settings: AudioSettings,
    callbacks: PeerCallbacks
  ) {
    this.sessionId =
      typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().slice(0, 8)
        : Math.random().toString(36).slice(2, 10);
    this.callsign = callsign;
    this.channelId = channelId;
    this.settings = settings;
    this.callbacks = callbacks;

    this.initIdentity();
    this.initLocalDiscovery();
  }

  private async initIdentity(): Promise<void> {
    this.localIdentity = await generateIdentityKeyPair();
    this.emitCrypto();
  }

  public updateConfig(callsign: string, channelId: number, settings: AudioSettings): void {
    const channelChanged = channelId !== this.channelId;
    this.callsign = callsign;
    this.channelId = channelId;
    this.settings = settings;
    if (channelChanged && this.dataChannel?.readyState === 'open') {
      this.sendEncryptedControl({ kind: 'channel', channelId, ts: Date.now() }).catch(() => {});
    }
    this.broadcastPresence();
  }

  public setUserVerified(verified: boolean): void {
    this.verifiedByUser = verified;
    this.emitCrypto();
  }

  private emitCrypto(): void {
    this.callbacks.onCryptoUpdate({
      localPublicFingerprint: this.localIdentity?.fingerprint ?? 'Initializing…',
      remotePublicFingerprint: this.derivedKeys?.remoteFingerprint ?? null,
      safetyCode: this.derivedKeys?.safetyCode ?? null,
      safetyWords: this.derivedKeys?.safetyWords ?? null,
      cipherSuite: 'ECDH P-256 · HKDF-SHA-256 · AES-GCM-256',
      voiceCipher: this.frameCipherActive
        ? 'DTLS-SRTP + AES-GCM-256 Frame Cipher'
        : 'DTLS-SRTP (Direct P2P)',
      keyEstablishedAt: this.derivedKeys?.establishedAt ?? null,
      messagesEncrypted: this.messagesEncrypted,
      messagesDecrypted: this.messagesDecrypted,
      verifiedByUser: this.verifiedByUser,
      frameCipherActive: this.frameCipherActive,
      frameCipherSupported: this.frameCipherSupported,
    });
  }

  private initLocalDiscovery(): void {
    if (typeof BroadcastChannel === 'undefined') return;
    try {
      this.bc = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
      this.bc.onmessage = async (event: MessageEvent<BroadcastSignalMessage>) => {
        const msg = event.data;
        if (!msg || msg.fromSessionId === this.sessionId) return;

        if (msg.type === 'presence') {
          this.localPeers.set(msg.fromSessionId, {
            sessionId: msg.fromSessionId,
            name: msg.name || 'Field Peer',
            channelId: msg.channelId ?? 1,
            lastSeen: Date.now(),
          });
          this.pruneLocalPeers();
          return;
        }

        if (msg.type === 'direct_offer' && msg.targetSessionId === this.sessionId && msg.packet) {
          try {
            const answerCode = await this.acceptOfferAndCreateAnswer(msg.packet);
            this.bc?.postMessage({
              type: 'direct_answer',
              fromSessionId: this.sessionId,
              targetSessionId: msg.fromSessionId,
              packet: answerCode,
            } satisfies BroadcastSignalMessage);
          } catch (err) {
            this.callbacks.onError(
              err instanceof Error ? err.message : 'Failed to answer local peer offer.'
            );
          }
          return;
        }

        if (msg.type === 'direct_answer' && msg.targetSessionId === this.sessionId && msg.packet) {
          try {
            await this.applyAnswer(msg.packet);
          } catch (err) {
            this.callbacks.onError(
              err instanceof Error ? err.message : 'Failed to finalize local peer connection.'
            );
          }
        }
      };

      this.broadcastPresence();
      this.presenceTimer = window.setInterval(() => {
        this.broadcastPresence();
        this.pruneLocalPeers();
      }, 2200);
    } catch {
      // BroadcastChannel unavailable in restricted contexts
    }
  }

  private broadcastPresence(): void {
    if (!this.bc) return;
    try {
      this.bc.postMessage({
        type: 'presence',
        fromSessionId: this.sessionId,
        name: this.callsign,
        channelId: this.channelId,
      } satisfies BroadcastSignalMessage);
    } catch {
      // Ignore
    }
  }

  private pruneLocalPeers(): void {
    const now = Date.now();
    for (const [id, peer] of this.localPeers.entries()) {
      if (now - peer.lastSeen > 6500) {
        this.localPeers.delete(id);
      }
    }
    this.callbacks.onLocalTabPeersChange(Array.from(this.localPeers.values()));
  }

  public async connectToLocalTabPeer(targetSessionId: string): Promise<void> {
    const offerCode = await this.createOffer();
    this.bc?.postMessage({
      type: 'direct_offer',
      fromSessionId: this.sessionId,
      targetSessionId,
      packet: offerCode,
    } satisfies BroadcastSignalMessage);
  }

  private buildIceConfig(): RTCConfiguration {
    const iceServers: RTCIceServer[] = this.settings.usePublicStun
      ? [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }]
      : [];
    return {
      iceServers,
      iceCandidatePoolSize: 2,
    };
  }

  private async ensurePeerConnection(): Promise<RTCPeerConnection> {
    if (!this.localIdentity) {
      this.localIdentity = await generateIdentityKeyPair();
    }
    this.closePeerConnectionOnly();

    const useEncodedStreams = this.settings.frameEncryption && this.frameCipherSupported;
    const pc = new RTCPeerConnection(
      useEncodedStreams
        ? ({ ...this.buildIceConfig(), encodedInsertableStreams: true } as RTCConfiguration)
        : this.buildIceConfig()
    );
    this.pc = pc;
    this.frameCipherActive = false;

    pc.oniceconnectionstatechange = () => {
      const state = pc.iceConnectionState;
      if (state === 'checking') {
        this.callbacks.onPhaseChange('connecting', 'Establishing direct peer link…');
      } else if (state === 'connected' || state === 'completed') {
        this.callbacks.onPhaseChange('connected', 'Direct P2P link active');
        this.startStatsPolling();
      } else if (state === 'disconnected') {
        this.callbacks.onPhaseChange('disconnected', 'Link interrupted — waiting to recover');
        this.callbacks.onRemoteTalkingChange(false);
      } else if (state === 'failed') {
        this.callbacks.onPhaseChange('error', 'Direct connection failed. Enable STUN or check Wi-Fi.');
        this.callbacks.onRemoteTalkingChange(false);
      } else if (state === 'closed') {
        this.callbacks.onPhaseChange('idle');
        this.callbacks.onRemoteTalkingChange(false);
      }
    };

    pc.ontrack = (event) => {
      const stream = event.streams[0] ?? new MediaStream([event.track]);
      if (this.derivedKeys && this.settings.frameEncryption && this.frameCipherSupported) {
        const applied = attachFrameDecryptor(event.receiver, this.derivedKeys.voiceKey);
        if (applied) {
          this.frameCipherActive = true;
          this.emitCrypto();
        }
      }
      radioAudio.attachRemoteStream(stream);
      this.callbacks.onRemoteStream(stream);
    };

    pc.ondatachannel = (event) => {
      this.setupDataChannel(event.channel);
    };

    // Attempt microphone attachment gracefully so data chat still works even without mic permission
    try {
      const stream = await radioAudio.acquireMic(this.settings);
      const track = stream.getAudioTracks()[0];
      if (track) {
        // In PTT mode start muted until user holds Talk
        track.enabled = this.settings.mode === 'duplex';
        pc.addTrack(track, stream);
      }
    } catch {
      // Allow text-only P2P pairing if microphone permission is denied/unavailable
    }

    return pc;
  }

  private setupDataChannel(dc: RTCDataChannel): void {
    this.dataChannel = dc;
    dc.onopen = () => {
      this.callbacks.onPhaseChange('connected', 'Encrypted P2P channel open');
      this.sendEncryptedControl({ kind: 'channel', channelId: this.channelId, ts: Date.now() }).catch(() => {});
      this.startStatsPolling();
    };
    dc.onclose = () => {
      if (this.pc?.iceConnectionState !== 'connected') {
        this.callbacks.onPhaseChange('disconnected', 'Data channel closed');
      }
    };
    dc.onmessage = async (event) => {
      if (typeof event.data !== 'string' || !this.derivedKeys) return;
      try {
        const envelope = JSON.parse(event.data) as EncryptedEnvelope;
        const payload = await decryptPayload<WireEvent>(this.derivedKeys.messageKey, envelope);
        this.messagesDecrypted += 1;
        this.emitCrypto();

        if (payload.kind === 'chat') {
          if (this.seenMessageIds.has(payload.id)) return;
          this.seenMessageIds.add(payload.id);
          radioAudio.playMessagePing();
          this.callbacks.onMessageReceived({
            id: payload.id,
            sender: 'remote',
            senderName: payload.senderName,
            channelId: payload.channelId,
            text: payload.text,
            timestamp: payload.ts,
            verified: this.verifiedByUser,
            envelope,
            delivery: 'received',
          });
        } else if (payload.kind === 'ptt') {
          this.callbacks.onRemoteTalkingChange(payload.active);
          if (payload.active) {
            radioAudio.playIncomingChirp();
          } else if (this.settings.rogerBeep) {
            radioAudio.playRogerBeep();
          }
        } else if (payload.kind === 'channel') {
          if (this.remotePeer) {
            this.remotePeer = { ...this.remotePeer, channelId: payload.channelId };
            this.callbacks.onRemotePeerChange(this.remotePeer);
          }
        }
      } catch {
        this.callbacks.onError('Rejected an unverified or malformed encrypted packet.');
      }
    };
  }

  private applySenderFrameCipher(): void {
    if (!this.pc || !this.derivedKeys || !this.settings.frameEncryption || !this.frameCipherSupported) {
      return;
    }
    const audioSender = this.pc.getSenders().find((s) => s.track?.kind === 'audio');
    if (audioSender) {
      const ok = attachFrameEncryptor(audioSender, this.derivedKeys.voiceKey);
      if (ok) {
        this.frameCipherActive = true;
        this.emitCrypto();
      }
    }
  }

  public async createOffer(): Promise<string> {
    this.callbacks.onPhaseChange('gathering', 'Generating encrypted invite & network path…');
    const pc = await this.ensurePeerConnection();
    const dc = pc.createDataChannel('fieldwave-e2ee', { ordered: true });
    this.setupDataChannel(dc);

    const preset = QUALITY_PRESETS[this.settings.quality];
    const offer = await pc.createOffer({
      offerToReceiveAudio: true,
      offerToReceiveVideo: false,
    });
    const tunedSdp = tuneOpusSdp(offer.sdp ?? '', preset.bitrateKbps, preset.ptimeMs);
    await pc.setLocalDescription({ type: 'offer', sdp: tunedSdp });
    await waitForIceGathering(pc, 2200);

    const finalSdp = pc.localDescription?.sdp ?? tunedSdp;
    const packet: SignalPacket = {
      t: 'offer',
      v: 1,
      sid: this.sessionId,
      name: this.callsign,
      ch: this.channelId,
      pub: this.localIdentity!.publicKeyB64,
      sdp: finalSdp,
    };
    this.callbacks.onPhaseChange('awaiting_answer', 'Share this code or QR with your peer');
    return encodeSignalPacket(packet);
  }

  public async acceptOfferAndCreateAnswer(offerCode: string): Promise<string> {
    const packet = decodeSignalPacket(offerCode);
    if (packet.t !== 'offer') {
      throw new Error('Expected an invite offer code (from the initiator).');
    }

    this.callbacks.onPhaseChange('gathering', 'Verifying key exchange & building answer…');
    const pc = await this.ensurePeerConnection();

    this.remotePeer = {
      name: packet.name,
      channelId: packet.ch,
      sessionId: packet.sid,
    };
    this.callbacks.onRemotePeerChange(this.remotePeer);

    this.verifiedByUser = false;
    this.derivedKeys = await deriveSessionKeys(this.localIdentity!, packet.pub, 'direct');
    this.emitCrypto();

    await pc.setRemoteDescription({ type: 'offer', sdp: packet.sdp });
    const preset = QUALITY_PRESETS[this.settings.quality];
    const answer = await pc.createAnswer();
    const tunedSdp = tuneOpusSdp(answer.sdp ?? '', preset.bitrateKbps, preset.ptimeMs);
    await pc.setLocalDescription({ type: 'answer', sdp: tunedSdp });
    await waitForIceGathering(pc, 2200);

    this.applySenderFrameCipher();

    const answerPacket: SignalPacket = {
      t: 'answer',
      v: 1,
      sid: this.sessionId,
      name: this.callsign,
      ch: this.channelId,
      pub: this.localIdentity!.publicKeyB64,
      sdp: pc.localDescription?.sdp ?? tunedSdp,
    };
    this.callbacks.onPhaseChange('connecting', 'Send answer code back to finish linking');
    return encodeSignalPacket(answerPacket);
  }

  public async applyAnswer(answerCode: string): Promise<void> {
    if (!this.pc || !this.localIdentity) {
      throw new Error('Create an invite first before pasting an answer code.');
    }
    const packet = decodeSignalPacket(answerCode);
    if (packet.t !== 'answer') {
      throw new Error('Expected a peer answer code.');
    }

    this.remotePeer = {
      name: packet.name,
      channelId: packet.ch,
      sessionId: packet.sid,
    };
    this.callbacks.onRemotePeerChange(this.remotePeer);

    this.verifiedByUser = false;
    this.derivedKeys = await deriveSessionKeys(this.localIdentity, packet.pub, 'direct');
    this.emitCrypto();

    await this.pc.setRemoteDescription({ type: 'answer', sdp: packet.sdp });
    this.applySenderFrameCipher();
    this.callbacks.onPhaseChange('connecting', 'Completing direct handshake…');
  }

  private async sendEncryptedControl(event: WireEvent): Promise<EncryptedEnvelope | null> {
    if (!this.dataChannel || this.dataChannel.readyState !== 'open' || !this.derivedKeys) {
      return null;
    }
    const envelope = await encryptPayload(this.derivedKeys.messageKey, event);
    this.dataChannel.send(JSON.stringify(envelope));
    this.messagesEncrypted += 1;
    this.emitCrypto();
    return envelope;
  }

  public async setTransmitting(active: boolean): Promise<void> {
    radioAudio.setMicTrackEnabled(active);
    await this.sendEncryptedControl({
      kind: 'ptt',
      active,
      senderName: this.callsign,
      ts: Date.now(),
    });
  }

  public async sendTextMessage(text: string): Promise<ChatMessage> {
    const id =
      typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const ts = Date.now();
    this.seenMessageIds.add(id);

    const payload: WireEvent = {
      kind: 'chat',
      id,
      text,
      senderName: this.callsign,
      channelId: this.channelId,
      ts,
    };

    if (this.dataChannel?.readyState === 'open' && this.derivedKeys) {
      const envelope = await encryptPayload(this.derivedKeys.messageKey, payload);
      this.dataChannel.send(JSON.stringify(envelope));
      this.messagesEncrypted += 1;
      this.emitCrypto();
      return {
        id,
        sender: 'local',
        senderName: this.callsign,
        channelId: this.channelId,
        text,
        timestamp: ts,
        verified: this.verifiedByUser,
        envelope,
        delivery: 'sent',
      };
    }

    // Even when offline/unpaired, encrypt locally with an ephemeral AES-GCM session key so user can inspect real ciphertext
    if (!this.localIdentity) {
      this.localIdentity = await generateIdentityKeyPair();
    }
    const tempPeer = await generateIdentityKeyPair();
    const localSession = await deriveSessionKeys(this.localIdentity, tempPeer.publicKeyB64, 'draft');
    const envelope = await encryptPayload(localSession.messageKey, payload);
    this.messagesEncrypted += 1;
    this.emitCrypto();

    return {
      id,
      sender: 'local',
      senderName: this.callsign,
      channelId: this.channelId,
      text,
      timestamp: ts,
      verified: false,
      envelope,
      delivery: 'encrypted_local',
    };
  }

  private startStatsPolling(): void {
    if (this.statsTimer) window.clearInterval(this.statsTimer);
    this.statsTimer = window.setInterval(async () => {
      if (!this.pc) return;
      try {
        const report = await this.pc.getStats();
        let rttMs: number | null = null;
        let jitterMs: number | null = null;
        let packetLossPct: number | null = null;
        let localCandidateType: string | null = null;
        let remoteCandidateType: string | null = null;
        let bytesSent = this.lastBytesSent;
        let bytesReceived = this.lastBytesReceived;
        let audioCodec: string | null = null;

        const candidates = new Map<string, string>();
        const codecs = new Map<string, string>();

        report.forEach((stat) => {
          if (stat.type === 'local-candidate' || stat.type === 'remote-candidate') {
            candidates.set(stat.id, stat.candidateType || 'host');
          }
          if (stat.type === 'codec' && stat.mimeType) {
            codecs.set(stat.id, stat.mimeType.replace('audio/', '').toUpperCase());
          }
        });

        report.forEach((stat) => {
          if (stat.type === 'candidate-pair' && stat.state === 'succeeded') {
            if (typeof stat.currentRoundTripTime === 'number') {
              rttMs = Math.round(stat.currentRoundTripTime * 1000);
            }
            if (stat.localCandidateId) {
              localCandidateType = candidates.get(stat.localCandidateId) ?? null;
            }
            if (stat.remoteCandidateId) {
              remoteCandidateType = candidates.get(stat.remoteCandidateId) ?? null;
            }
          }
          if (stat.type === 'inbound-rtp' && stat.kind === 'audio') {
            if (typeof stat.jitter === 'number') {
              jitterMs = Math.round(stat.jitter * 1000);
            }
            const lost = typeof stat.packetsLost === 'number' ? stat.packetsLost : 0;
            const recv = typeof stat.packetsReceived === 'number' ? stat.packetsReceived : 0;
            if (lost + recv > 0) {
              packetLossPct = Number(((lost / (lost + recv)) * 100).toFixed(1));
            }
            if (typeof stat.bytesReceived === 'number') {
              bytesReceived = stat.bytesReceived;
              this.lastBytesReceived = bytesReceived;
            }
            if (stat.codecId && codecs.has(stat.codecId)) {
              audioCodec = codecs.get(stat.codecId) ?? null;
            }
          }
          if (stat.type === 'outbound-rtp' && stat.kind === 'audio') {
            if (typeof stat.bytesSent === 'number') {
              bytesSent = stat.bytesSent;
              this.lastBytesSent = bytesSent;
            }
            if (!audioCodec && stat.codecId && codecs.has(stat.codecId)) {
              audioCodec = codecs.get(stat.codecId) ?? null;
            }
          }
        });

        this.callbacks.onStatsUpdate({
          rttMs,
          jitterMs,
          packetLossPct,
          localCandidateType,
          remoteCandidateType,
          bytesSent,
          bytesReceived,
          audioCodec,
        });
      } catch {
        // Ignore transient stats errors
      }
    }, 1500);
  }

  private closePeerConnectionOnly(): void {
    if (this.statsTimer) {
      window.clearInterval(this.statsTimer);
      this.statsTimer = null;
    }
    this.dataChannel?.close();
    this.dataChannel = null;
    this.pc?.close();
    this.pc = null;
    this.callbacks.onRemoteStream(null);
    this.callbacks.onRemoteTalkingChange(false);
    this.lastBytesSent = 0;
    this.lastBytesReceived = 0;
  }

  public disconnect(): void {
    this.closePeerConnectionOnly();
    this.derivedKeys = null;
    this.remotePeer = null;
    this.verifiedByUser = false;
    this.frameCipherActive = false;
    this.callbacks.onRemotePeerChange(null);
    this.callbacks.onPhaseChange('idle');
    this.callbacks.onStatsUpdate({
      rttMs: null,
      jitterMs: null,
      packetLossPct: null,
      localCandidateType: null,
      remoteCandidateType: null,
      bytesSent: 0,
      bytesReceived: 0,
      audioCodec: null,
    });
    this.emitCrypto();
  }

  public destroy(): void {
    this.disconnect();
    if (this.presenceTimer) {
      window.clearInterval(this.presenceTimer);
      this.presenceTimer = null;
    }
    this.bc?.close();
    this.bc = null;
  }
}
