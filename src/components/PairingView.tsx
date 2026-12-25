import { useState, useEffect } from 'react';
import {
  Copy,
  Check,
  QrCode,
  Camera,
  Link2,
  Unlink,
  Wifi,
  Globe,
  RefreshCw,
} from 'lucide-react';
import { QrCodeDisplay } from './QrCodeDisplay';
import { QrScannerModal } from './QrScannerModal';
import { extractShareableUrl, readPairingCodeFromHash } from '../lib/sdp';
import type {
  AudioSettings,
  ConnectionPhase,
  LocalTabPeer,
} from '../types/radio';

interface Props {
  phase: ConnectionPhase;
  phaseDetail?: string;
  remotePeer: { name: string; channelId: number; sessionId: string } | null;
  localTabPeers: LocalTabPeer[];
  audioSettings: AudioSettings;
  onUpdateAudioSettings: (patch: Partial<AudioSettings>) => void;
  onCreateOffer: () => Promise<string>;
  onAcceptOffer: (offerCode: string) => Promise<string>;
  onApplyAnswer: (answerCode: string) => Promise<void>;
  onConnectLocalPeer: (sessionId: string) => Promise<void>;
  onDisconnect: () => void;
}

export function PairingView({
  phase,
  phaseDetail,
  remotePeer,
  localTabPeers,
  audioSettings,
  onUpdateAudioSettings,
  onCreateOffer,
  onAcceptOffer,
  onApplyAnswer,
  onConnectLocalPeer,
  onDisconnect,
}: Props) {
  const [role, setRole] = useState<'create' | 'join'>('create');
  const [offerCode, setOfferCode] = useState('');
  const [answerCode, setAnswerCode] = useState('');
  const [inputOffer, setInputOffer] = useState('');
  const [inputAnswer, setInputAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [scannerTarget, setScannerTarget] = useState<'offer' | 'answer' | null>(null);

  // Auto-load offer code if opened via shareable #pair=... URL
  useEffect(() => {
    const fromHash = readPairingCodeFromHash();
    if (fromHash && fromHash.startsWith('FW1:')) {
      setRole('join');
      setInputOffer(fromHash);
    }
  }, []);

  const copyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      setError('Could not access clipboard. Copy manually from the box.');
    }
  };

  const handleCreateInvite = async () => {
    setBusy(true);
    setError(null);
    setAnswerCode('');
    try {
      const code = await onCreateOffer();
      setOfferCode(code);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create pairing invite.');
    } finally {
      setBusy(false);
    }
  };

  const handleAcceptInvite = async (raw?: string) => {
    const code = (raw ?? inputOffer).trim();
    if (!code) {
      setError('Paste or scan the peer invite code first.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const generatedAnswer = await onAcceptOffer(code);
      setAnswerCode(generatedAnswer);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid invite code.');
    } finally {
      setBusy(false);
    }
  };

  const handleApplyAnswer = async (raw?: string) => {
    const code = (raw ?? inputAnswer).trim();
    if (!code) {
      setError('Paste or scan the answer code from your peer.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onApplyAnswer(code);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid answer code.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Network Path Control */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-neutral-200 dark:border-neutral-800">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-neutral-900 dark:text-neutral-100">
            Direct Peer Pairing
          </h1>
          <p className="mt-1.5 text-sm text-neutral-600 dark:text-neutral-400 max-w-2xl leading-relaxed">
            Connect two devices directly with WebRTC and ECDH key exchange—no signaling server, no accounts, and no cloud relay required.
          </p>
        </div>

        {phase === 'connected' && remotePeer && (
          <button
            type="button"
            onClick={onDisconnect}
            className="min-h-[44px] px-4 py-2 rounded-xl border border-red-300 dark:border-red-900/70 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 text-sm font-medium inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Unlink className="w-4 h-4" />
            Disconnect {remotePeer.name}
          </button>
        )}
      </div>

      {/* Connected Status Banner */}
      {phase === 'connected' && remotePeer && (
        <div className="rounded-2xl bg-emerald-500/10 border border-emerald-600/30 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-emerald-800 dark:text-emerald-300">
              Connected directly to {remotePeer.name}
            </p>
            <p className="text-xs text-emerald-700/80 dark:text-emerald-400/90 mt-0.5">
              Channel CH-{String(remotePeer.channelId).padStart(2, '0')} · {phaseDetail || 'End-to-end encrypted audio and messaging active.'}
            </p>
          </div>
          <span className="font-mono text-xs text-emerald-800 dark:text-emerald-300 tabular-nums">
            ID {remotePeer.sessionId}
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.4fr)_minmax(300px,0.6fr)] gap-6 items-start">
        {/* Manual / QR Serverless Handshake */}
        <section className="rounded-2xl bg-white dark:bg-[#16191D] border border-neutral-200 dark:border-neutral-800 p-5 sm:p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
              QR & Code Handshake
            </h2>
            <div className="inline-flex p-1 rounded-xl bg-neutral-100 dark:bg-[#101215] border border-neutral-200 dark:border-neutral-800">
              <button
                type="button"
                onClick={() => {
                  setRole('create');
                  setError(null);
                }}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  role === 'create'
                    ? 'bg-white dark:bg-[#22262C] text-neutral-900 dark:text-neutral-100 shadow-sm'
                    : 'text-neutral-600 dark:text-neutral-400'
                }`}
              >
                01. Create Invite
              </button>
              <button
                type="button"
                onClick={() => {
                  setRole('join');
                  setError(null);
                }}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  role === 'join'
                    ? 'bg-white dark:bg-[#22262C] text-neutral-900 dark:text-neutral-100 shadow-sm'
                    : 'text-neutral-600 dark:text-neutral-400'
                }`}
              >
                02. Join Peer
              </button>
            </div>
          </div>

          {error && (
            <div className="rounded-xl bg-red-500/10 border border-red-500/30 px-4 py-3 text-sm text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          {role === 'create' ? (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleCreateInvite}
                  disabled={busy}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#EA580C] hover:bg-[#F97316] disabled:opacity-50 text-white text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
                >
                  {busy ? <RefreshCw className="w-4 h-4 animate-spin" /> : <QrCode className="w-4 h-4" />}
                  {offerCode ? 'Regenerate Invite' : 'Create Invite Code'}
                </button>
                <span className="text-xs text-neutral-500 dark:text-neutral-400">
                  Generates a local SDP offer and ephemeral ECDH public key.
                </span>
              </div>

              {offerCode && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-neutral-200 dark:border-neutral-800">
                  <QrCodeDisplay
                    value={offerCode}
                    label="Have the other phone scan this QR code from Join Peer."
                  />

                  <div className="space-y-4 flex flex-col justify-between">
                    <div>
                      <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5">
                        Step A — Share Invite Code
                      </label>
                      <textarea
                        readOnly
                        value={offerCode}
                        rows={4}
                        className="w-full rounded-xl bg-neutral-100 dark:bg-[#101215] border border-neutral-200 dark:border-neutral-800 p-3 font-mono text-[11px] text-neutral-800 dark:text-neutral-200 break-all focus:outline-none"
                      />
                      <div className="mt-2 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => copyText(offerCode, 'offer')}
                          className="min-h-[40px] px-3.5 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 inline-flex items-center gap-1.5"
                        >
                          {copiedKey === 'offer' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                          {copiedKey === 'offer' ? 'Copied' : 'Copy Code'}
                        </button>
                        <button
                          type="button"
                          onClick={() => copyText(extractShareableUrl(offerCode), 'link')}
                          className="min-h-[40px] px-3.5 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 inline-flex items-center gap-1.5"
                        >
                          {copiedKey === 'link' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Link2 className="w-3.5 h-3.5" />}
                          {copiedKey === 'link' ? 'Link Copied' : 'Copy Link'}
                        </button>
                      </div>
                    </div>

                    <div className="pt-4 border-t border-neutral-200 dark:border-neutral-800">
                      <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5">
                        Step B — Paste or Scan Peer Answer
                      </label>
                      <textarea
                        value={inputAnswer}
                        onChange={(e) => setInputAnswer(e.target.value)}
                        placeholder="Paste FW1: answer code here…"
                        rows={3}
                        className="w-full rounded-xl bg-white dark:bg-[#101215] border border-neutral-300 dark:border-neutral-700 p-3 font-mono text-[11px] text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-[#EA580C]/40"
                      />
                      <div className="mt-2 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => setScannerTarget('answer')}
                          className="min-h-[44px] px-4 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 text-sm font-medium text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 inline-flex items-center gap-2"
                        >
                          <Camera className="w-4 h-4" />
                          Scan Answer QR
                        </button>
                        <button
                          type="button"
                          onClick={() => handleApplyAnswer()}
                          disabled={busy || !inputAnswer.trim()}
                          className="min-h-[44px] px-5 py-2 rounded-xl bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 disabled:opacity-40 text-sm font-medium transition-colors"
                        >
                          Complete Link
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-6">
              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5">
                  Step A — Scan or Paste Peer Invite Code
                </label>
                <textarea
                  value={inputOffer}
                  onChange={(e) => setInputOffer(e.target.value)}
                  placeholder="Paste FW1: invite code here…"
                  rows={4}
                  className="w-full rounded-xl bg-white dark:bg-[#101215] border border-neutral-300 dark:border-neutral-700 p-3 font-mono text-[11px] text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-[#EA580C]/40"
                />
                <div className="mt-3 flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={() => setScannerTarget('offer')}
                    className="min-h-[44px] px-4 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 text-sm font-medium text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 inline-flex items-center gap-2"
                  >
                    <Camera className="w-4 h-4" />
                    Scan Peer QR
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAcceptInvite()}
                    disabled={busy || !inputOffer.trim()}
                    className="min-h-[44px] px-5 py-2 rounded-xl bg-[#EA580C] hover:bg-[#F97316] disabled:opacity-40 text-white text-sm font-medium inline-flex items-center gap-2"
                  >
                    {busy && <RefreshCw className="w-4 h-4 animate-spin" />}
                    Generate Answer Code
                  </button>
                </div>
              </div>

              {answerCode && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-5 border-t border-neutral-200 dark:border-neutral-800">
                  <QrCodeDisplay
                    value={answerCode}
                    label="Show this answer QR to the peer phone to complete direct pairing."
                  />
                  <div className="space-y-3">
                    <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">
                      Step B — Send Answer Back
                    </label>
                    <textarea
                      readOnly
                      value={answerCode}
                      rows={5}
                      className="w-full rounded-xl bg-neutral-100 dark:bg-[#101215] border border-neutral-200 dark:border-neutral-800 p-3 font-mono text-[11px] text-neutral-800 dark:text-neutral-200 break-all focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => copyText(answerCode, 'answer')}
                      className="min-h-[44px] px-4 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 text-sm font-medium text-neutral-900 dark:text-neutral-100 hover:bg-neutral-100 dark:hover:bg-neutral-800 inline-flex items-center gap-2"
                    >
                      {copiedKey === 'answer' ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
                      {copiedKey === 'answer' ? 'Answer Copied' : 'Copy Answer Code'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Right Column: Local Tab Instant Discovery + Network Transport */}
        <div className="space-y-6">
          <section className="rounded-2xl bg-white dark:bg-[#16191D] border border-neutral-200 dark:border-neutral-800 p-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
                Nearby Tabs & Windows
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1 leading-relaxed">
                Open FieldWave in a second browser window on this device to test live WebRTC audio and E2EE chat in one click.
              </p>
            </div>

            {localTabPeers.length === 0 ? (
              <div className="rounded-xl bg-neutral-50 dark:bg-[#101215] border border-dashed border-neutral-300 dark:border-neutral-800 p-4 text-xs text-neutral-500 dark:text-neutral-400 text-center">
                No other FieldWave tabs detected right now.
              </div>
            ) : (
              <div className="divide-y divide-neutral-200 dark:divide-neutral-800">
                {localTabPeers.map((peer) => (
                  <div
                    key={peer.sessionId}
                    className="py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-neutral-900 dark:text-neutral-100 truncate">
                        {peer.name}
                      </div>
                      <div className="text-xs font-mono text-neutral-500 dark:text-neutral-400 tabular-nums">
                        CH-{String(peer.channelId).padStart(2, '0')} · {peer.sessionId}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onConnectLocalPeer(peer.sessionId)}
                      className="min-h-[40px] px-3.5 py-2 rounded-lg bg-[#EA580C] hover:bg-[#F97316] text-white text-xs font-medium whitespace-nowrap shrink-0"
                    >
                      Connect
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl bg-white dark:bg-[#16191D] border border-neutral-200 dark:border-neutral-800 p-5 space-y-4">
            <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
              Network Discovery
            </h2>

            <div className="space-y-3">
              <button
                type="button"
                onClick={() => onUpdateAudioSettings({ usePublicStun: false })}
                className={`w-full text-left rounded-xl border p-3.5 transition-colors ${
                  !audioSettings.usePublicStun
                    ? 'border-[#EA580C] bg-[#EA580C]/5'
                    : 'border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-[#1C2026]'
                }`}
              >
                <div className="flex items-center gap-2 text-sm font-medium text-neutral-900 dark:text-neutral-100">
                  <Wifi className="w-4 h-4 text-[#EA580C]" />
                  Standalone LAN / Hotspot
                </div>
                <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
                  Zero external servers. Phones connect directly on the same Wi-Fi or portable hotspot.
                </p>
              </button>

              <button
                type="button"
                onClick={() => onUpdateAudioSettings({ usePublicStun: true })}
                className={`w-full text-left rounded-xl border p-3.5 transition-colors ${
                  audioSettings.usePublicStun
                    ? 'border-[#EA580C] bg-[#EA580C]/5'
                    : 'border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-[#1C2026]'
                }`}
              >
                <div className="flex items-center gap-2 text-sm font-medium text-neutral-900 dark:text-neutral-100">
                  <Globe className="w-4 h-4 text-[#EA580C]" />
                  Internet NAT Discovery (STUN)
                </div>
                <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
                  Helps direct pairing across mobile networks without relaying voice or text content.
                </p>
              </button>
            </div>
          </section>
        </div>
      </div>

      {scannerTarget && (
        <QrScannerModal
          title={scannerTarget === 'offer' ? 'Scan Peer Invite QR' : 'Scan Peer Answer QR'}
          onScan={(text) => {
            const target = scannerTarget;
            setScannerTarget(null);
            if (target === 'offer') {
              setInputOffer(text);
              handleAcceptInvite(text);
            } else {
              setInputAnswer(text);
              handleApplyAnswer(text);
            }
          }}
          onClose={() => setScannerTarget(null)}
        />
      )}
    </div>
  );
}
