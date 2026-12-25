import { useState } from 'react';
import { Download, Copy, Check, Sun, Moon, FileCode, Smartphone } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';
import {
  ANDROID_TEMPLATE_FILES,
  downloadAndroidApkKitZip,
  downloadSingleFile,
} from '../lib/androidExport';
import { QUALITY_PRESETS } from '../lib/audio';
import type { AudioQualityPreset, AudioSettings } from '../types/radio';

interface Props {
  callsign: string;
  onCallsignChange: (name: string) => void;
  audioSettings: AudioSettings;
  onUpdateAudioSettings: (patch: Partial<AudioSettings>) => void;
  theme: 'dark' | 'light';
  onThemeChange: (theme: 'dark' | 'light') => void;
}

export function AndroidView({
  callsign,
  onCallsignChange,
  audioSettings,
  onUpdateAudioSettings,
  theme,
  onThemeChange,
}: Props) {
  const [selectedFileIndex, setSelectedFileIndex] = useState(0);
  const [zipping, setZipping] = useState(false);
  const [copied, setCopied] = useState(false);

  const selectedFile = ANDROID_TEMPLATE_FILES[selectedFileIndex];

  const handleDownloadZip = async () => {
    setZipping(true);
    try {
      await downloadAndroidApkKitZip();
    } finally {
      setZipping(false);
    }
  };

  const handleCopyFile = async () => {
    try {
      await navigator.clipboard.writeText(selectedFile.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const toggleSetting = (key: keyof AudioSettings) => {
    onUpdateAudioSettings({ [key]: !audioSettings[key] } as Partial<AudioSettings>);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-neutral-200 dark:border-neutral-800">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-neutral-900 dark:text-neutral-100">
            Android APK & Radio Settings
          </h1>
          <p className="mt-1.5 text-sm text-neutral-600 dark:text-neutral-400 max-w-2xl leading-relaxed">
            Install FieldWave offline directly on Android, or export the standalone Capacitor Android Studio kit to build a sideloadable APK.
          </p>
        </div>

        <PWAInstallButton variant="primary" />
      </div>

      {/* Audio & Device Preferences */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-2xl bg-white dark:bg-[#16191D] border border-neutral-200 dark:border-neutral-800 p-5 sm:p-6 space-y-5">
          <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
            Device & Display
          </h2>

          <div>
            <label
              htmlFor="callsign-input"
              className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5"
            >
              Radio Callsign
            </label>
            <input
              id="callsign-input"
              type="text"
              maxLength={24}
              value={callsign}
              onChange={(e) => onCallsignChange(e.target.value)}
              placeholder="Unit-01"
              className="w-full min-h-[44px] px-4 rounded-xl bg-neutral-50 dark:bg-[#101215] border border-neutral-200 dark:border-neutral-700 text-sm text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-[#EA580C]/40"
            />
          </div>

          <div>
            <div className="text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-2">
              Opus Voice Quality & Latency
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(['narrow', 'standard', 'wide'] as AudioQualityPreset[]).map((q) => {
                const p = QUALITY_PRESETS[q];
                const active = audioSettings.quality === q;
                return (
                  <button
                    key={q}
                    type="button"
                    onClick={() => onUpdateAudioSettings({ quality: q })}
                    className={`min-h-[58px] px-3 py-2.5 rounded-xl border text-left transition-colors ${
                      active
                        ? 'border-[#EA580C] bg-[#EA580C]/8 text-neutral-900 dark:text-neutral-100'
                        : 'border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-50 dark:hover:bg-[#1C2026]'
                    }`}
                  >
                    <div className="text-xs font-semibold">{p.label}</div>
                    <div className="text-[11px] font-mono mt-0.5 tabular-nums opacity-80">
                      {p.bitrateKbps}k · {p.ptimeMs}ms
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-neutral-200 dark:border-neutral-800">
            <div>
              <div className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
                Interface Theme
              </div>
              <div className="text-xs text-neutral-500 dark:text-neutral-400">
                Switch between carbon night and daylight contrast.
              </div>
            </div>
            <div className="inline-flex p-1 rounded-xl bg-neutral-100 dark:bg-[#101215] border border-neutral-200 dark:border-neutral-800">
              <button
                type="button"
                onClick={() => onThemeChange('dark')}
                aria-label="Dark theme"
                className={`min-h-[38px] px-3 rounded-lg inline-flex items-center gap-1.5 text-xs font-medium ${
                  theme === 'dark'
                    ? 'bg-white dark:bg-[#22262C] text-neutral-900 dark:text-neutral-100 shadow-sm'
                    : 'text-neutral-500'
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
                Dark
              </button>
              <button
                type="button"
                onClick={() => onThemeChange('light')}
                aria-label="Light theme"
                className={`min-h-[38px] px-3 rounded-lg inline-flex items-center gap-1.5 text-xs font-medium ${
                  theme === 'light'
                    ? 'bg-white dark:bg-[#22262C] text-neutral-900 dark:text-neutral-100 shadow-sm'
                    : 'text-neutral-500'
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
                Light
              </button>
            </div>
          </div>
        </section>

        <section className="rounded-2xl bg-white dark:bg-[#16191D] border border-neutral-200 dark:border-neutral-800 p-5 sm:p-6">
          <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100 mb-3">
            Audio Hardware & Cryptography
          </h2>
          <div className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {(
              [
                {
                  key: 'rogerBeep',
                  label: 'Roger Beep Tone',
                  detail: 'Play end-of-transmission chirp on PTT release.',
                },
                {
                  key: 'pttClick',
                  label: 'PTT Key-Up Tone',
                  detail: 'Subtle tactile chirp when pressing Talk.',
                },
                {
                  key: 'haptics',
                  label: 'Android Vibration Haptics',
                  detail: 'Short tactile pulse when keying the microphone.',
                },
                {
                  key: 'echoCancellation',
                  label: 'Echo Cancellation',
                  detail: 'Reduces speaker feedback on handheld devices.',
                },
                {
                  key: 'noiseSuppression',
                  label: 'Wind & Noise Suppression',
                  detail: 'Filters background hum during outdoor voice chat.',
                },
                {
                  key: 'frameEncryption',
                  label: 'Frame-Level Audio Cipher',
                  detail: 'Adds AES-GCM-256 above DTLS-SRTP where supported.',
                },
              ] as const
            ).map((item) => {
              const checked = Boolean(audioSettings[item.key]);
              return (
                <div
                  key={item.key}
                  className="py-3.5 flex items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
                      {item.label}
                    </div>
                    <div className="text-xs text-neutral-500 dark:text-neutral-400">
                      {item.detail}
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={checked}
                    aria-label={item.label}
                    onClick={() => toggleSetting(item.key)}
                    className={`w-12 h-7 rounded-full transition-colors relative shrink-0 ${
                      checked ? 'bg-[#EA580C]' : 'bg-neutral-300 dark:bg-neutral-700'
                    }`}
                  >
                    <span
                      className={`absolute top-1 left-1 w-5 h-5 rounded-full bg-white shadow transition-transform duration-150 ${
                        checked ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Downloadable Standalone Android APK Project Kit */}
      <section className="rounded-2xl bg-white dark:bg-[#16191D] border border-neutral-200 dark:border-neutral-800 overflow-hidden">
        <div className="p-5 sm:p-6 border-b border-neutral-200 dark:border-neutral-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5 text-[#EA580C]" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
                Standalone Android APK Build Kit
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5 leading-relaxed">
                Includes Capacitor config, Android permissions manifest, Kotlin WebRTC permission handler, and Gradle APK build guide.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleDownloadZip}
            disabled={zipping}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-neutral-900 dark:bg-neutral-100 hover:bg-neutral-800 dark:hover:bg-neutral-200 text-white dark:text-neutral-900 text-sm font-medium inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            {zipping ? 'Bundling…' : 'Download APK Kit (.zip)'}
          </button>
        </div>

        {/* File Tabs */}
        <div className="flex items-center gap-1 px-4 pt-3 overflow-x-auto border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-[#121518] field-scroll">
          {ANDROID_TEMPLATE_FILES.map((file, idx) => {
            const active = idx === selectedFileIndex;
            return (
              <button
                key={file.path}
                type="button"
                onClick={() => setSelectedFileIndex(idx)}
                className={`min-h-[40px] px-3.5 py-2 text-xs font-mono font-medium inline-flex items-center gap-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-[#EA580C] text-neutral-900 dark:text-neutral-100'
                    : 'border-transparent text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                }`}
              >
                <FileCode className="w-3.5 h-3.5" />
                {file.title}
              </button>
            );
          })}
        </div>

        <div className="p-5 sm:p-6 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <p className="text-xs text-neutral-600 dark:text-neutral-400">
              {selectedFile.description}
            </p>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopyFile}
                className="min-h-[38px] px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-medium text-neutral-800 dark:text-neutral-200 inline-flex items-center gap-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
              <button
                type="button"
                onClick={() => downloadSingleFile(selectedFile.title, selectedFile.content)}
                className="min-h-[38px] px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-medium text-neutral-800 dark:text-neutral-200 inline-flex items-center gap-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                <Download className="w-3.5 h-3.5" />
                Save File
              </button>
            </div>
          </div>

          <pre className="w-full max-h-[380px] overflow-auto field-scroll rounded-xl bg-[#0F1114] text-neutral-200 border border-neutral-800 p-4 font-mono text-xs leading-relaxed">
            <code>{selectedFile.content}</code>
          </pre>
        </div>
      </section>
    </div>
  );
}
