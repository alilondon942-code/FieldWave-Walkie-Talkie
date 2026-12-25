import { useEffect, useRef, useState, useCallback } from 'react';
import {
  Radio,
  MessageSquare,
  QrCode,
  Shield,
  Smartphone,
  WifiOff,
} from 'lucide-react';
import { FieldWavePeer } from './lib/p2p';
import { readPairingCodeFromHash } from './lib/sdp';
import { supportsEncodedAudioStreams } from './lib/crypto';
import { radioAudio } from './lib/audio';
import { useOnlineStatus } from './hooks/usePWAInstall';
import { RadioView } from './components/RadioView';
import { ChatPanel } from './components/ChatPanel';
import { PairingView } from './components/PairingView';
import { SecurityView } from './components/SecurityView';
import { AndroidView } from './components/AndroidView';
import {
  DEFAULT_AUDIO_SETTINGS,
  RADIO_CHANNELS,
  type AppTab,
  type AudioSettings,
  type ChatMessage,
  type ConnectionPhase,
  type ConnectionStats,
  type LocalTabPeer,
  type SessionCryptoInfo,
  type StoredPreferences,
} from './types/radio';

const PREFS_KEY = 'fieldwave_prefs_v1';
const MESSAGES_KEY = 'fieldwave_messages_v1';

function loadPreferences(): StoredPreferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredPreferences>;
      return {
        callsign: parsed.callsign?.trim() || `Unit-${Math.floor(10 + Math.random() * 89)}`,
        channelId: parsed.channelId && parsed.channelId >= 1 && parsed.channelId <= 8 ? parsed.channelId : 1,
        theme: parsed.theme === 'light' ? 'light' : 'dark',
        audio: { ...DEFAULT_AUDIO_SETTINGS, ...(parsed.audio ?? {}) },
      };
    }
  } catch {
    // Fallback to defaults
  }
  return {
    callsign: `Unit-${Math.floor(10 + Math.random() * 89)}`,
    channelId: 1,
    theme: 'dark',
    audio: DEFAULT_AUDIO_SETTINGS,
  };
}

function loadMessages(): ChatMessage[] {
  try {
    const raw = localStorage.getItem(MESSAGES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ChatMessage[];
      if (Array.isArray(parsed)) return parsed.slice(-100);
    }
  } catch {
    // Ignore storage errors
  }
  return [];
}

const INITIAL_CRYPTO: SessionCryptoInfo = {
  localPublicFingerprint: 'Initializing…',
  remotePublicFingerprint: null,
  safetyCode: null,
  safetyWords: null,
  cipherSuite: 'ECDH P-256 · HKDF-SHA-256 · AES-GCM-256',
  voiceCipher: 'DTLS-SRTP (Direct P2P)',
  keyEstablishedAt: null,
  messagesEncrypted: 0,
  messagesDecrypted: 0,
  verifiedByUser: false,
  frameCipherActive: false,
  frameCipherSupported: supportsEncodedAudioStreams(),
};

const INITIAL_STATS: ConnectionStats = {
  rttMs: null,
  jitterMs: null,
  packetLossPct: null,
  localCandidateType: null,
  remoteCandidateType: null,
  bytesSent: 0,
  bytesReceived: 0,
  audioCodec: null,
};

const NAV_ITEMS: { id: AppTab; label: string; icon: typeof Radio }[] = [
  { id: 'radio', label: 'Radio', icon: Radio },
  { id: 'chat', label: 'Chat', icon: MessageSquare },
  { id: 'pairing', label: 'Pairing', icon: QrCode },
  { id: 'security', label: 'Security', icon: Shield },
  { id: 'android', label: 'Android', icon: Smartphone },
];

export default function App() {
  const [prefs, setPrefs] = useState<StoredPreferences>(() => loadPreferences());
  const [activeTab, setActiveTab] = useState<AppTab>(() =>
    readPairingCodeFromHash() ? 'pairing' : 'radio'
  );
  const [phase, setPhase] = useState<ConnectionPhase>('idle');
  const [phaseDetail, setPhaseDetail] = useState<string | undefined>(undefined);
  const [remotePeer, setRemotePeer] = useState<{
    name: string;
    channelId: number;
    sessionId: string;
  } | null>(null);
  const [remoteTalking, setRemoteTalking] = useState(false);
  const [cryptoInfo, setCryptoInfo] = useState<SessionCryptoInfo>(INITIAL_CRYPTO);
  const [stats, setStats] = useState<ConnectionStats>(INITIAL_STATS);
  const [localTabPeers, setLocalTabPeers] = useState<LocalTabPeer[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>(() => loadMessages());
  const [toastError, setToastError] = useState<string | null>(null);

  const isOnline = useOnlineStatus();
  const peerRef = useRef<FieldWavePeer | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);

  // Sync dark/light theme class on document root
  useEffect(() => {
    const root = document.documentElement;
    if (prefs.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', prefs.theme === 'dark' ? '#111315' : '#F4F5F7');
    }
  }, [prefs.theme]);

  // Persist user preferences and message history locally
  useEffect(() => {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // Ignore quota errors
    }
  }, [prefs]);

  useEffect(() => {
    try {
      localStorage.setItem(MESSAGES_KEY, JSON.stringify(messages.slice(-100)));
    } catch {
      // Ignore quota errors
    }
  }, [messages]);

  // Initialize standalone P2P WebRTC engine once
  useEffect(() => {
    const peer = new FieldWavePeer(prefs.callsign, prefs.channelId, prefs.audio, {
      onPhaseChange: (nextPhase, detail) => {
        setPhase(nextPhase);
        setPhaseDetail(detail);
      },
      onRemotePeerChange: (nextPeer) => {
        setRemotePeer(nextPeer);
      },
      onCryptoUpdate: (info) => {
        setCryptoInfo(info);
      },
      onMessageReceived: (msg) => {
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      },
      onRemoteTalkingChange: (talking) => {
        setRemoteTalking(talking);
      },
      onRemoteStream: (stream) => {
        const el = remoteAudioRef.current;
        if (!el) return;
        el.srcObject = stream;
        if (stream) {
          el.play().catch(() => {});
        }
      },
      onStatsUpdate: (nextStats) => {
        setStats(nextStats);
      },
      onLocalTabPeersChange: (peers) => {
        setLocalTabPeers(peers);
      },
      onError: (errMsg) => {
        setToastError(errMsg);
        window.setTimeout(() => setToastError(null), 5000);
      },
    });
    peerRef.current = peer;

    return () => {
      peer.destroy();
      peerRef.current = null;
      radioAudio.releaseMic();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Push config changes to peer engine without recreating connection
  useEffect(() => {
    peerRef.current?.updateConfig(prefs.callsign, prefs.channelId, prefs.audio);
  }, [prefs.callsign, prefs.channelId, prefs.audio]);

  const handleUpdateAudioSettings = useCallback((patch: Partial<AudioSettings>) => {
    setPrefs((prev) => ({
      ...prev,
      audio: { ...prev.audio, ...patch },
    }));
  }, []);

  const handleSendMessage = useCallback(async (text: string) => {
    if (!peerRef.current) return;
    const msg = await peerRef.current.sendTextMessage(text);
    setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
  }, []);

  const handleTransmitChange = useCallback(async (active: boolean) => {
    await peerRef.current?.setTransmitting(active);
  }, []);

  const activeChannel =
    RADIO_CHANNELS.find((c) => c.id === prefs.channelId) ?? RADIO_CHANNELS[0];

  const handlePrimaryHeaderAction = () => {
    if (phase === 'connected') {
      peerRef.current?.disconnect();
    } else {
      setActiveTab('pairing');
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F5F7] text-[#111315] dark:bg-[#0E1012] dark:text-[#F1F3F5] transition-colors">
      {/* Hidden audio element for remote WebRTC incoming voice playback */}
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      {/* Top Navigation Bar — strict 3-zone contract */}
      <header className="sticky top-0 z-30 h-[56px] sm:h-[64px] bg-white/90 dark:bg-[#111315]/90 backdrop-blur-md border-b border-neutral-200 dark:border-neutral-800/90 pt-safe">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-8">
          {/* Zone 1: Single text brand wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('radio')}
            className="font-display text-lg font-bold tracking-tight text-neutral-900 dark:text-neutral-100 whitespace-nowrap shrink-0"
          >
            FieldWave
          </button>

          {/* Zone 2: 5 single-line text nav links (desktop) */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium"
          >
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-[#EA580C] text-neutral-900 dark:text-neutral-100'
                      : 'border-transparent text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <button
            type="button"
            onClick={handlePrimaryHeaderAction}
            className={`min-h-[38px] px-4 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              phase === 'connected'
                ? 'bg-neutral-200 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 hover:bg-neutral-300 dark:hover:bg-neutral-700'
                : 'bg-[#EA580C] hover:bg-[#F97316] text-white'
            }`}
          >
            {phase === 'connected' ? 'Disconnect' : 'Pair Peer'}
          </button>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-7 pb-24 md:pb-10">
        {!isOnline && (
          <div className="mb-4 rounded-xl bg-amber-500/10 border border-amber-500/30 px-4 py-2.5 flex items-center gap-2.5 text-xs font-medium text-amber-800 dark:text-amber-300">
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>Offline mode — app runs locally. Direct LAN or hotspot pairing still works.</span>
          </div>
        )}

        {toastError && (
          <div className="mb-4 rounded-xl bg-red-500/10 border border-red-500/30 px-4 py-3 flex items-center justify-between gap-3 text-sm text-red-700 dark:text-red-300">
            <span>{toastError}</span>
            <button
              type="button"
              onClick={() => setToastError(null)}
              className="text-xs font-medium underline shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {activeTab === 'radio' && (
          <RadioView
            channelId={prefs.channelId}
            onChannelChange={(id) => setPrefs((prev) => ({ ...prev, channelId: id }))}
            phase={phase}
            phaseDetail={phaseDetail}
            remotePeer={remotePeer}
            remoteTalking={remoteTalking}
            audioSettings={prefs.audio}
            onUpdateAudioSettings={handleUpdateAudioSettings}
            cryptoInfo={cryptoInfo}
            stats={stats}
            messages={messages}
            onSendMessage={handleSendMessage}
            onTransmitChange={handleTransmitChange}
            onOpenPairing={() => setActiveTab('pairing')}
          />
        )}

        {activeTab === 'chat' && (
          <ChatPanel
            messages={messages}
            phase={phase}
            channelCode={activeChannel.code}
            onSendMessage={handleSendMessage}
          />
        )}

        {activeTab === 'pairing' && (
          <PairingView
            phase={phase}
            phaseDetail={phaseDetail}
            remotePeer={remotePeer}
            localTabPeers={localTabPeers}
            audioSettings={prefs.audio}
            onUpdateAudioSettings={handleUpdateAudioSettings}
            onCreateOffer={() => peerRef.current!.createOffer()}
            onAcceptOffer={(code) => peerRef.current!.acceptOfferAndCreateAnswer(code)}
            onApplyAnswer={(code) => peerRef.current!.applyAnswer(code)}
            onConnectLocalPeer={(sid) => peerRef.current!.connectToLocalTabPeer(sid)}
            onDisconnect={() => peerRef.current?.disconnect()}
          />
        )}

        {activeTab === 'security' && (
          <SecurityView
            cryptoInfo={cryptoInfo}
            stats={stats}
            phase={phase}
            remotePeerName={remotePeer?.name ?? null}
            onToggleVerified={(verified) => peerRef.current?.setUserVerified(verified)}
          />
        )}

        {activeTab === 'android' && (
          <AndroidView
            callsign={prefs.callsign}
            onCallsignChange={(name) => setPrefs((prev) => ({ ...prev, callsign: name }))}
            audioSettings={prefs.audio}
            onUpdateAudioSettings={handleUpdateAudioSettings}
            theme={prefs.theme}
            onThemeChange={(theme) => setPrefs((prev) => ({ ...prev, theme }))}
          />
        )}
      </main>

      {/* Mobile Bottom Tab Bar — compact 56px thumb-zone navigation */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#111315]/95 backdrop-blur-md border-t border-neutral-200 dark:border-neutral-800 pb-safe"
      >
        <div className="grid grid-cols-5 h-[56px] items-center">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`h-full min-w-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  active
                    ? 'text-[#EA580C]'
                    : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                }`}
              >
                <Icon className="w-5 h-5" strokeWidth={active ? 2.25 : 1.75} />
                <span className="text-[10px] font-medium tracking-tight leading-none whitespace-nowrap">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
