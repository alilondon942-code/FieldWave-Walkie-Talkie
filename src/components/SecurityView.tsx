import { useState } from 'react';
import { ShieldCheck, Lock, Play, RefreshCw, Check } from 'lucide-react';
import { runLocalCryptoSelfTest, type CryptoSelfTestResult } from '../lib/crypto';
import type { ConnectionPhase, ConnectionStats, SessionCryptoInfo } from '../types/radio';

interface Props {
  cryptoInfo: SessionCryptoInfo;
  stats: ConnectionStats;
  phase: ConnectionPhase;
  remotePeerName: string | null;
  onToggleVerified: (verified: boolean) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function SecurityView({
  cryptoInfo,
  stats,
  phase,
  remotePeerName,
  onToggleVerified,
}: Props) {
  const [sampleInput, setSampleInput] = useState('Meet at north gate at 18:30');
  const [testResult, setTestResult] = useState<CryptoSelfTestResult | null>(null);
  const [running, setRunning] = useState(false);

  const handleRunTest = async () => {
    const trimmed = sampleInput.trim() || 'FieldWave E2EE check';
    setRunning(true);
    try {
      const result = await runLocalCryptoSelfTest(trimmed);
      setTestResult(result);
    } finally {
      setRunning(false);
    }
  };

  const isConnected = phase === 'connected';

  return (
    <div className="space-y-6">
      <div className="pb-5 border-b border-neutral-200 dark:border-neutral-800">
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-neutral-900 dark:text-neutral-100">
          Encryption & Link Health
        </h1>
        <p className="mt-1.5 text-sm text-neutral-600 dark:text-neutral-400 max-w-2xl leading-relaxed">
          All voice calls and text messages use ephemeral ECDH P-256 key agreement and AES-GCM-256 encryption directly between devices.
        </p>
      </div>

      {/* Key Metrics Row (real measured values, unboxed typography inside clean surface) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white dark:bg-[#16191D] border border-neutral-200 dark:border-neutral-800 p-4">
          <div className="text-xs text-neutral-500 dark:text-neutral-400">Round-Trip Latency</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-neutral-900 dark:text-neutral-100 tabular-nums">
            {stats.rttMs !== null ? `${stats.rttMs} ms` : '—'}
          </div>
          <div className="mt-1 text-[11px] text-neutral-500 dark:text-neutral-400">
            {isConnected ? 'Measured over ICE pair' : 'Pair a peer to measure'}
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#16191D] border border-neutral-200 dark:border-neutral-800 p-4">
          <div className="text-xs text-neutral-500 dark:text-neutral-400">Audio Jitter</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-neutral-900 dark:text-neutral-100 tabular-nums">
            {stats.jitterMs !== null ? `${stats.jitterMs} ms` : '—'}
          </div>
          <div className="mt-1 text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums">
            {stats.packetLossPct !== null ? `${stats.packetLossPct}% packet loss` : 'Opus 10 ms framing'}
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#16191D] border border-neutral-200 dark:border-neutral-800 p-4">
          <div className="text-xs text-neutral-500 dark:text-neutral-400">Encrypted Packets</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-neutral-900 dark:text-neutral-100 tabular-nums">
            {cryptoInfo.messagesEncrypted} / {cryptoInfo.messagesDecrypted}
          </div>
          <div className="mt-1 text-[11px] text-neutral-500 dark:text-neutral-400">
            Sent / Received this session
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#16191D] border border-neutral-200 dark:border-neutral-800 p-4">
          <div className="text-xs text-neutral-500 dark:text-neutral-400">Media Traffic</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-neutral-900 dark:text-neutral-100 tabular-nums">
            {formatBytes(stats.bytesSent + stats.bytesReceived)}
          </div>
          <div className="mt-1 text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums">
            {stats.audioCodec ? `Codec ${stats.audioCodec}` : 'Direct peer transfer'}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Session Keys & Safety Code */}
        <section className="rounded-2xl bg-white dark:bg-[#16191D] border border-neutral-200 dark:border-neutral-800 p-5 sm:p-6 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
                Session Key Verification
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
                Compare this safety code verbally with your peer to confirm no interception.
              </p>
            </div>
            <ShieldCheck
              className={`w-5 h-5 shrink-0 ${
                cryptoInfo.verifiedByUser ? 'text-emerald-500' : 'text-neutral-400'
              }`}
            />
          </div>

          <dl className="divide-y divide-neutral-200 dark:divide-neutral-800 text-sm">
            <div className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
              <dt className="text-neutral-500 dark:text-neutral-400 text-xs">Cipher Suite</dt>
              <dd className="font-mono text-xs text-neutral-900 dark:text-neutral-100">
                {cryptoInfo.cipherSuite}
              </dd>
            </div>
            <div className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
              <dt className="text-neutral-500 dark:text-neutral-400 text-xs">Voice Transport</dt>
              <dd className="font-mono text-xs text-neutral-900 dark:text-neutral-100">
                {cryptoInfo.voiceCipher}
              </dd>
            </div>
            <div className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
              <dt className="text-neutral-500 dark:text-neutral-400 text-xs">Your Device Key</dt>
              <dd className="font-mono text-xs text-neutral-900 dark:text-neutral-100 tabular-nums">
                {cryptoInfo.localPublicFingerprint}
              </dd>
            </div>
            <div className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
              <dt className="text-neutral-500 dark:text-neutral-400 text-xs">
                {remotePeerName ? `${remotePeerName} Key` : 'Remote Peer Key'}
              </dt>
              <dd className="font-mono text-xs text-neutral-900 dark:text-neutral-100 tabular-nums">
                {cryptoInfo.remotePublicFingerprint ?? 'Not paired yet'}
              </dd>
            </div>
            <div className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
              <dt className="text-neutral-500 dark:text-neutral-400 text-xs">ICE Route</dt>
              <dd className="font-mono text-xs text-neutral-900 dark:text-neutral-100">
                {stats.localCandidateType && stats.remoteCandidateType
                  ? `${stats.localCandidateType} → ${stats.remoteCandidateType}`
                  : 'Waiting for link'}
              </dd>
            </div>
          </dl>

          {cryptoInfo.safetyCode && cryptoInfo.safetyWords ? (
            <div className="rounded-xl bg-neutral-100 dark:bg-[#101215] border border-neutral-200 dark:border-neutral-800 p-4 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-neutral-500 dark:text-neutral-400">
                  Safety Verification Code
                </span>
                <span className="font-mono text-xl font-semibold tracking-widest text-neutral-900 dark:text-neutral-100 tabular-nums">
                  {cryptoInfo.safetyCode.slice(0, 3)} {cryptoInfo.safetyCode.slice(3)}
                </span>
              </div>
              <div className="text-xs font-mono text-neutral-600 dark:text-neutral-300">
                {cryptoInfo.safetyWords.join(' · ')}
              </div>
              <button
                type="button"
                onClick={() => onToggleVerified(!cryptoInfo.verifiedByUser)}
                className={`w-full min-h-[44px] rounded-xl text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors ${
                  cryptoInfo.verifiedByUser
                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                    : 'bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900'
                }`}
              >
                <Check className="w-4 h-4" />
                {cryptoInfo.verifiedByUser ? 'Safety Code Verified' : 'Confirm Codes Match'}
              </button>
            </div>
          ) : (
            <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
              Pair with another device to generate a shared 6-digit safety code. Frame-level AES-GCM encryption status:{' '}
              <span className="text-neutral-800 dark:text-neutral-200 font-medium">
                {cryptoInfo.frameCipherSupported
                  ? 'Supported by this browser'
                  : 'Using direct WebRTC DTLS-SRTP'}
              </span>
              .
            </p>
          )}
        </section>

        {/* Interactive Local Web Crypto Self-Test */}
        <section className="rounded-2xl bg-white dark:bg-[#16191D] border border-neutral-200 dark:border-neutral-800 p-5 sm:p-6 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
                Verify Encryption Locally
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
                Runs a real ECDH P-256 key exchange, HKDF derivation, and AES-GCM-256 encrypt/decrypt round-trip inside your browser.
              </p>
            </div>
            <Lock className="w-5 h-5 text-neutral-400 shrink-0" />
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={sampleInput}
              onChange={(e) => setSampleInput(e.target.value)}
              aria-label="Test message to encrypt"
              className="flex-1 min-h-[44px] px-4 rounded-xl bg-neutral-50 dark:bg-[#101215] border border-neutral-200 dark:border-neutral-700 text-sm text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-[#EA580C]/40"
            />
            <button
              type="button"
              onClick={handleRunTest}
              disabled={running}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#EA580C] hover:bg-[#F97316] text-white text-sm font-medium inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
            >
              {running ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
              Run Test
            </button>
          </div>

          {testResult && (
            <div className="rounded-xl bg-neutral-100 dark:bg-[#101215] border border-neutral-200 dark:border-neutral-800 p-4 space-y-2.5 font-mono text-[11px] break-all">
              <div className="flex items-center justify-between text-xs font-sans font-medium">
                <span className={testResult.passed ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500'}>
                  {testResult.passed ? 'Round-trip verified' : 'Verification failed'}
                </span>
                <span className="font-mono text-neutral-500 tabular-nums">
                  {testResult.elapsedMs} ms
                </span>
              </div>
              <div>
                <span className="text-neutral-500">IV (96-bit hex): </span>
                <span className="text-neutral-800 dark:text-neutral-200">{testResult.ivHex}</span>
              </div>
              <div>
                <span className="text-neutral-500">Ciphertext ({testResult.ciphertextBytes} B): </span>
                <span className="text-neutral-800 dark:text-neutral-200">{testResult.ciphertextHex}</span>
              </div>
              <div>
                <span className="text-neutral-500">Decrypted: </span>
                <span className="text-neutral-900 dark:text-neutral-100">{testResult.decrypted}</span>
              </div>
              <div>
                <span className="text-neutral-500">Derived SAS: </span>
                <span className="text-neutral-900 dark:text-neutral-100">
                  {testResult.safetyCode.slice(0, 3)} {testResult.safetyCode.slice(3)} · {testResult.safetyWords.join(' ')}
                </span>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
