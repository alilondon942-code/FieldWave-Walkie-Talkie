import { useEffect, useState, useCallback, useRef } from 'react';
import {
  Mic,
  MicOff,
  Lock,
  Unlock,
  PhoneCall,
  Radio as RadioIcon,
  Headphones,
  ArrowRight,
  ShieldCheck,
} from 'lucide-react';
import { WaveformDisplay } from './WaveformDisplay';
import { ChatPanel } from './ChatPanel';
import { QUALITY_PRESETS, radioAudio } from '../lib/audio';
import {
  RADIO_CHANNELS,
  type AudioSettings,
  type ChatMessage,
  type ConnectionPhase,
  type ConnectionStats,
  type SessionCryptoInfo,
} from '../types/radio';

interface Props {
  channelId: number;
  onChannelChange: (id: number) => void;
  phase: ConnectionPhase;
  phaseDetail?: string;
  remotePeer: { name: string; channelId: number; sessionId: string } | null;
  remoteTalking: boolean;
  audioSettings: AudioSettings;
  onUpdateAudioSettings: (patch: Partial<AudioSettings>) => void;
  cryptoInfo: SessionCryptoInfo;
  stats: ConnectionStats;
  messages: ChatMessage[];
  onSendMessage: (text: string) => Promise<void>;
  onTransmitChange: (active: boolean) => Promise<void>;
  onOpenPairing: () => void;
}

export function RadioView({
  channelId,
  onChannelChange,
  phase,
  phaseDetail,
  remotePeer,
  remoteTalking,
  audioSettings,
  onUpdateAudioSettings,
  cryptoInfo,
  stats,
  messages,
  onSendMessage,
  onTransmitChange,
  onOpenPairing,
}: Props) {
  const [isHoldingPtt, setIsHoldingPtt] = useState(false);
  const [isTxLocked, setIsTxLocked] = useState(false);
  const [isDuplexMuted, setIsDuplexMuted] = useState(false);
  const [micTestActive, setMicTestActive] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);

  const activeChannel =
    RADIO_CHANNELS.find((c) => c.id === channelId) ?? RADIO_CHANNELS[0];
  const preset = QUALITY_PRESETS[audioSettings.quality];
  const isConnected = phase === 'connected';
  const isTransmitting =
    audioSettings.mode === 'ptt'
      ? isHoldingPtt || isTxLocked || micTestActive
      : isConnected && !isDuplexMuted;

  const isTxRef = useRef(false);

  const startTx = useCallback(async () => {
    if (isTxRef.current) return;
    isTxRef.current = true;
    setMicError(null);
    radioAudio.unlock();
    try {
      await radioAudio.acquireMic(audioSettings);
      if (audioSettings.pttClick) radioAudio.playPttPress();
      if (audioSettings.haptics) radioAudio.vibrate(18);
      setIsHoldingPtt(true);
      await onTransmitChange(true);
    } catch {
      isTxRef.current = false;
      setMicError('Microphone access is blocked. Allow microphone permission in your browser or Android settings.');
    }
  }, [audioSettings, onTransmitChange]);

  const stopTx = useCallback(async () => {
    if (!isTxRef.current) return;
    isTxRef.current = false;
    setIsHoldingPtt(false);
    if (!isTxLocked) {
      if (audioSettings.rogerBeep) radioAudio.playRogerBeep();
      if (audioSettings.haptics) radioAudio.vibrate(12);
      await onTransmitChange(false);
    }
  }, [audioSettings, isTxLocked, onTransmitChange]);

  const toggleTxLock = async () => {
    setMicError(null);
    radioAudio.unlock();
    if (!isTxLocked) {
      try {
        await radioAudio.acquireMic(audioSettings);
        if (audioSettings.pttClick) radioAudio.playPttPress();
        if (audioSettings.haptics) radioAudio.vibrate([15, 25, 15]);
        setIsTxLocked(true);
        await onTransmitChange(true);
      } catch {
        setMicError('Microphone access is blocked. Allow microphone permission to lock transmit.');
      }
    } else {
      setIsTxLocked(false);
      setIsHoldingPtt(false);
      isTxRef.current = false;
      if (audioSettings.rogerBeep) radioAudio.playRogerBeep();
      if (audioSettings.haptics) radioAudio.vibrate(12);
      await onTransmitChange(false);
    }
  };

  const toggleMicTest = async () => {
    setMicError(null);
    radioAudio.unlock();
    if (!micTestActive) {
      try {
        await radioAudio.acquireMic(audioSettings);
        radioAudio.setMicTrackEnabled(true);
        radioAudio.setLocalLoopback(true);
        setMicTestActive(true);
      } catch {
        setMicError('Allow microphone permission to run the local audio check.');
      }
    } else {
      radioAudio.setLocalLoopback(false);
      if (!isTxLocked && !isHoldingPtt && audioSettings.mode === 'ptt') {
        radioAudio.setMicTrackEnabled(false);
      }
      setMicTestActive(false);
    }
  };

  const toggleDuplexMute = async () => {
    const nextMuted = !isDuplexMuted;
    setIsDuplexMuted(nextMuted);
    radioAudio.unlock();
    try {
      await radioAudio.acquireMic(audioSettings);
      await onTransmitChange(!nextMuted);
    } catch {
      setMicError('Allow microphone permission for open voice calls.');
    }
  };

  const switchMode = async (mode: 'ptt' | 'duplex') => {
    onUpdateAudioSettings({ mode });
    setIsTxLocked(false);
    setIsHoldingPtt(false);
    setIsDuplexMuted(false);
    isTxRef.current = false;
    if (mode === 'duplex' && isConnected) {
      try {
        await radioAudio.acquireMic(audioSettings);
        await onTransmitChange(true);
      } catch {
        setMicError('Allow microphone permission for open voice calls.');
      }
    } else {
      await onTransmitChange(false);
    }
  };

  // Spacebar push-to-talk shortcut on desktop
  useEffect(() => {
    const isTypingTarget = (el: EventTarget | null) => {
      if (!(el instanceof HTMLElement)) return false;
      const tag = el.tagName.toLowerCase();
      return tag === 'input' || tag === 'textarea' || el.isContentEditable;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat || audioSettings.mode !== 'ptt' || isTypingTarget(e.target)) {
        return;
      }
      e.preventDefault();
      startTx();
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || audioSettings.mode !== 'ptt' || isTypingTarget(e.target)) {
        return;
      }
      e.preventDefault();
      stopTx();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [audioSettings.mode, startTx, stopTx]);

  useEffect(() => {
    return () => {
      radioAudio.setLocalLoopback(false);
    };
  }, []);

  const statusHeadline = micTestActive
    ? 'Mic loopback active'
    : remoteTalking
      ? `Receiving from ${remotePeer?.name ?? 'peer'}`
      : isTransmitting
        ? 'Transmitting live audio'
        : isConnected
          ? `Linked with ${remotePeer?.name ?? 'peer'}`
          : phase === 'awaiting_answer'
            ? 'Waiting for peer answer'
            : phase === 'connecting' || phase === 'gathering'
              ? 'Establishing direct link'
              : 'Ready to pair';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.25fr)_minmax(340px,0.75fr)] gap-6 items-start">
      {/* Primary Transceiver Unit */}
      <section className="rounded-3xl bg-white dark:bg-[#16191D] border border-neutral-200 dark:border-neutral-800 p-5 sm:p-7 flex flex-col justify-between gap-6">
        {/* Frequency Readout & Channel Controls */}
        <div className="flex flex-col gap-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                {activeChannel.code} · {activeChannel.label} · {preset.label} ({preset.bitrateKbps} kbps)
              </div>
              <div className="mt-1 flex items-baseline gap-2.5">
                <span className="font-mono text-4xl sm:text-5xl font-semibold tracking-tight text-neutral-900 dark:text-neutral-100 tabular-nums">
                  {activeChannel.frequencyMhz}
                </span>
                <span className="font-mono text-sm text-neutral-500 dark:text-neutral-400">
                  MHz
                </span>
              </div>
            </div>

            {/* Subtle anodized speaker grille motif */}
            <div
              aria-hidden="true"
              className="hidden sm:block w-24 h-12 rounded-xl speaker-grille text-neutral-300 dark:text-neutral-700 shrink-0"
            />
          </div>

          {/* Unboxed connection & encryption state line */}
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 pb-4 border-b border-neutral-200 dark:border-neutral-800">
            <div className="flex items-center gap-2.5 text-sm">
              {(isConnected || micTestActive || isTransmitting || remoteTalking) && (
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    isTransmitting
                      ? 'bg-[#EA580C]'
                      : remoteTalking || isConnected
                        ? 'bg-emerald-500'
                        : 'bg-neutral-400'
                  }`}
                />
              )}
              <span className="font-medium text-neutral-900 dark:text-neutral-100">
                {statusHeadline}
              </span>
              {stats.rttMs !== null && isConnected && (
                <>
                  <span className="text-neutral-400" aria-hidden="true">·</span>
                  <span className="font-mono text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
                    {stats.rttMs} ms
                  </span>
                </>
              )}
            </div>

            <div className="flex items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
              {cryptoInfo.verifiedByUser ? (
                <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Key verified
                </span>
              ) : (
                <span className="inline-flex items-center gap-1">
                  <Lock className="w-3.5 h-3.5" />
                  {cryptoInfo.frameCipherActive ? 'DTLS-SRTP + AES-GCM' : 'DTLS-SRTP E2EE'}
                </span>
              )}
              {!isConnected && (
                <>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={onOpenPairing}
                    className="inline-flex items-center gap-1 font-medium text-[#EA580C] hover:text-[#F97316] whitespace-nowrap shrink-0"
                  >
                    Pair device
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </div>
          </div>

          {phaseDetail && phase !== 'connected' && phase !== 'idle' && (
            <p className="text-xs text-neutral-600 dark:text-neutral-400 -mt-2">
              {phaseDetail}
            </p>
          )}

          {/* Channel selector row */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 field-scroll">
            {RADIO_CHANNELS.map((ch) => {
              const selected = ch.id === channelId;
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => onChannelChange(ch.id)}
                  className={`min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-mono font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                    selected
                      ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900'
                      : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200 dark:bg-[#1E2228] dark:text-neutral-300 dark:hover:bg-[#282D35]'
                  }`}
                >
                  {ch.code}
                </button>
              );
            })}
          </div>
        </div>

        {/* Live Waveform Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <WaveformDisplay
            source="local"
            active={isTransmitting}
            label="Microphone (TX)"
            accent="orange"
            height={66}
          />
          <WaveformDisplay
            source="remote"
            active={remoteTalking}
            label={remotePeer ? `${remotePeer.name} (RX)` : 'Incoming Audio (RX)'}
            accent="emerald"
            height={66}
          />
        </div>

        {/* Mode Segmented Toggle */}
        <div className="flex items-center justify-center">
          <div className="inline-flex items-center p-1 rounded-xl bg-neutral-100 dark:bg-[#101215] border border-neutral-200 dark:border-neutral-800">
            <button
              type="button"
              onClick={() => switchMode('ptt')}
              className={`min-h-[40px] px-4 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                audioSettings.mode === 'ptt'
                  ? 'bg-white dark:bg-[#22262C] text-neutral-900 dark:text-neutral-100 shadow-sm'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
              }`}
            >
              <RadioIcon className="w-3.5 h-3.5" />
              Push-to-Talk
            </button>
            <button
              type="button"
              onClick={() => switchMode('duplex')}
              className={`min-h-[40px] px-4 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                audioSettings.mode === 'duplex'
                  ? 'bg-white dark:bg-[#22262C] text-neutral-900 dark:text-neutral-100 shadow-sm'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
              }`}
            >
              <PhoneCall className="w-3.5 h-3.5" />
              Open Call
            </button>
          </div>
        </div>

        {/* Dominant Hardware Focal Anchor: Tactile PTT Button */}
        <div className="flex flex-col items-center justify-center py-2">
          {audioSettings.mode === 'ptt' ? (
            <div className="relative p-4 rounded-full ptt-bezel border border-neutral-200 dark:border-neutral-800 shadow-lg">
              <button
                type="button"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  if (!isTxLocked) startTx();
                }}
                onPointerUp={() => {
                  if (!isTxLocked) stopTx();
                }}
                onPointerCancel={() => {
                  if (!isTxLocked) stopTx();
                }}
                aria-label={isTransmitting ? 'Transmitting audio' : 'Hold to talk'}
                className={`w-48 h-48 sm:w-56 sm:h-56 rounded-full flex flex-col items-center justify-center gap-2.5 select-none touch-none transition-transform duration-150 ptt-surface focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#EA580C]/50 ${
                  isHoldingPtt || isTxLocked
                    ? 'bg-[#EA580C] text-white scale-[0.96] shadow-inner'
                    : 'bg-[#1D2127] hover:bg-[#252A32] dark:bg-[#EA580C] dark:hover:bg-[#F97316] text-white active:scale-[0.96]'
                }`}
              >
                <Mic className="w-10 h-10" strokeWidth={2} />
                <span className="font-display text-lg font-semibold tracking-tight">
                  {isTxLocked
                    ? 'Locked On'
                    : isHoldingPtt
                      ? 'Transmitting'
                      : 'Hold to Talk'}
                </span>
                <span className="text-[11px] opacity-80 font-mono">
                  {isTxLocked ? 'Tap lock to stop' : 'Hold or press Space'}
                </span>
              </button>
            </div>
          ) : (
            <div className="relative p-4 rounded-full ptt-bezel border border-neutral-200 dark:border-neutral-800 shadow-lg">
              <button
                type="button"
                onClick={toggleDuplexMute}
                aria-label={isDuplexMuted ? 'Unmute microphone' : 'Mute microphone'}
                className={`w-48 h-48 sm:w-56 sm:h-56 rounded-full flex flex-col items-center justify-center gap-2.5 select-none transition-transform duration-150 active:scale-[0.96] ptt-surface focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#EA580C]/50 ${
                  isDuplexMuted
                    ? 'bg-neutral-700 hover:bg-neutral-600 text-neutral-100'
                    : 'bg-[#EA580C] hover:bg-[#F97316] text-white'
                }`}
              >
                {isDuplexMuted ? <MicOff className="w-10 h-10" /> : <Mic className="w-10 h-10" />}
                <span className="font-display text-lg font-semibold tracking-tight">
                  {isDuplexMuted ? 'Muted' : 'Mic Live'}
                </span>
                <span className="text-[11px] opacity-80 font-mono">
                  {isConnected ? 'Full-duplex voice' : 'Tap to mute/unmute'}
                </span>
              </button>
            </div>
          )}

          {micError && (
            <p className="mt-4 text-xs text-red-600 dark:text-red-400 text-center max-w-sm">
              {micError}
            </p>
          )}
        </div>

        {/* Secondary Hardware Controls */}
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2 border-t border-neutral-200 dark:border-neutral-800">
          {audioSettings.mode === 'ptt' && (
            <button
              type="button"
              onClick={toggleTxLock}
              className={`min-h-[44px] px-4 py-2 rounded-xl text-sm font-medium inline-flex items-center gap-2 border transition-colors whitespace-nowrap shrink-0 ${
                isTxLocked
                  ? 'bg-[#EA580C]/10 border-[#EA580C] text-[#EA580C]'
                  : 'border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800'
              }`}
            >
              {isTxLocked ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
              {isTxLocked ? 'Unlock TX' : 'Lock Hands-Free'}
            </button>
          )}

          <button
            type="button"
            onClick={toggleMicTest}
            className={`min-h-[44px] px-4 py-2 rounded-xl text-sm font-medium inline-flex items-center gap-2 border transition-colors whitespace-nowrap shrink-0 ${
              micTestActive
                ? 'bg-emerald-500/10 border-emerald-600 text-emerald-700 dark:text-emerald-400'
                : 'border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800'
            }`}
          >
            <Headphones className="w-4 h-4" />
            {micTestActive ? 'Stop Mic Check' : 'Mic Check'}
          </button>
        </div>
      </section>

      {/* Integrated Desktop Encrypted Chat Column */}
      <div className="hidden lg:block h-full">
        <ChatPanel
          messages={messages}
          phase={phase}
          channelCode={activeChannel.code}
          onSendMessage={onSendMessage}
          compact
        />
      </div>
    </div>
  );
}
