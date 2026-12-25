import { useState, useRef, useEffect } from 'react';
import { Lock, Send, ChevronDown, ChevronUp, ShieldCheck } from 'lucide-react';
import { envelopePreviewHex } from '../lib/crypto';
import type { ChatMessage, ConnectionPhase } from '../types/radio';

interface Props {
  messages: ChatMessage[];
  phase: ConnectionPhase;
  channelCode: string;
  onSendMessage: (text: string) => Promise<void>;
  compact?: boolean;
}

export function ChatPanel({
  messages,
  phase,
  channelCode,
  onSendMessage,
  compact = false,
}: Props) {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || sending) return;
    setSending(true);
    try {
      await onSendMessage(trimmed);
      setDraft('');
    } finally {
      setSending(false);
    }
  };

  const isConnected = phase === 'connected';

  return (
    <div
      className={`flex flex-col bg-white dark:bg-[#16191D] border border-neutral-200 dark:border-neutral-800 rounded-2xl overflow-hidden ${
        compact ? 'h-full min-h-[420px] max-h-[680px]' : 'min-h-[calc(100vh-12rem)] max-h-[calc(100vh-10rem)]'
      }`}
    >
      <div className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100 truncate">
            Encrypted Messages
          </h2>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5 tabular-nums truncate">
            {channelCode} · AES-GCM-256 · {isConnected ? 'Direct P2P' : 'Local encryption active'}
          </p>
        </div>
        <Lock className="w-4 h-4 text-neutral-400 shrink-0" aria-hidden="true" />
      </div>

      <div className="flex-1 overflow-y-auto field-scroll px-5 py-4 space-y-4">
        {messages.length === 0 ? (
          <div className="h-full min-h-[200px] flex flex-col items-center justify-center text-center px-4">
            <div className="w-11 h-11 rounded-full bg-neutral-100 dark:bg-neutral-800/80 flex items-center justify-center mb-3">
              <Lock className="w-5 h-5 text-neutral-500 dark:text-neutral-400" />
            </div>
            <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
              No messages on {channelCode}
            </p>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1 max-w-xs leading-relaxed">
              {isConnected
                ? 'Messages are encrypted on your device with AES-GCM-256 before leaving over WebRTC.'
                : 'Pair a peer to chat directly, or send a note now to inspect its encrypted envelope.'}
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const isLocal = msg.sender === 'local';
            const isOpen = expandedId === msg.id;
            const timeStr = new Date(msg.timestamp).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            });

            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isLocal ? 'items-end' : 'items-start'}`}
              >
                <div className="flex items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400 mb-1 tabular-nums">
                  <span className="font-medium text-neutral-700 dark:text-neutral-300">
                    {isLocal ? 'You' : msg.senderName}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{timeStr}</span>
                  {msg.verified && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        Verified
                      </span>
                    </>
                  )}
                </div>

                <div
                  className={`max-w-[88%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed break-words ${
                    isLocal
                      ? 'bg-[#EA580C] text-white rounded-br-md'
                      : 'bg-neutral-100 dark:bg-[#22262C] text-neutral-900 dark:text-neutral-100 rounded-bl-md'
                  }`}
                >
                  {msg.text}
                </div>

                <div className="mt-1 flex items-center gap-2 text-[11px] text-neutral-500 dark:text-neutral-400">
                  <span>
                    {msg.delivery === 'sent'
                      ? 'Sent directly'
                      : msg.delivery === 'received'
                        ? 'Decrypted on device'
                        : 'Encrypted locally (unpaired)'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => setExpandedId(isOpen ? null : msg.id)}
                    className="inline-flex items-center gap-0.5 hover:text-neutral-900 dark:hover:text-neutral-200 underline-offset-2 hover:underline"
                  >
                    Cipher
                    {isOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                  </button>
                </div>

                {isOpen && (
                  <div className="mt-2 w-full max-w-[92%] rounded-xl bg-neutral-100 dark:bg-[#101215] border border-neutral-200 dark:border-neutral-800 p-3 font-mono text-[11px] text-neutral-700 dark:text-neutral-300 space-y-1 break-all">
                    <div>
                      <span className="text-neutral-500">Algorithm: </span>
                      AES-GCM-256 (v{msg.envelope.v})
                    </div>
                    <div>
                      <span className="text-neutral-500">IV (96-bit): </span>
                      {msg.envelope.iv}
                    </div>
                    <div>
                      <span className="text-neutral-500">Ciphertext: </span>
                      {envelopePreviewHex(msg.envelope)}
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      <form
        onSubmit={handleSubmit}
        className="p-3 border-t border-neutral-200 dark:border-neutral-800 flex items-center gap-2 bg-neutral-50/70 dark:bg-[#13161A]"
      >
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={isConnected ? 'Write encrypted message…' : 'Write note (local E2EE preview)…'}
          aria-label="Encrypted message input"
          className="flex-1 min-h-[44px] px-4 rounded-xl bg-white dark:bg-[#1C2026] border border-neutral-200 dark:border-neutral-700 text-sm text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-[#EA580C]/50"
        />
        <button
          type="submit"
          disabled={!draft.trim() || sending}
          aria-label="Send encrypted message"
          className="min-w-[44px] min-h-[44px] px-4 rounded-xl bg-[#EA580C] hover:bg-[#F97316] disabled:opacity-40 disabled:hover:bg-[#EA580C] text-white inline-flex items-center justify-center transition-colors shrink-0 active:scale-[0.97]"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
}
