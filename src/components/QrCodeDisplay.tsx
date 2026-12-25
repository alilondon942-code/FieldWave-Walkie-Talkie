import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

interface Props {
  value: string;
  label: string;
}

export function QrCodeDisplay({ value, label }: Props) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setError(null);
    QRCode.toDataURL(value, {
      errorCorrectionLevel: 'L',
      margin: 2,
      width: 320,
      color: {
        dark: '#111315',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) {
          setError('Invite string is too long for a single QR code. Use Copy Code instead.');
        }
      });
    return () => {
      active = false;
    };
  }, [value]);

  if (error) {
    return (
      <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#101215] p-4 text-sm text-neutral-600 dark:text-neutral-400">
        {error}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="p-3 rounded-2xl bg-white border border-neutral-200 dark:border-neutral-700 shadow-sm">
        {dataUrl ? (
          <img
            src={dataUrl}
            alt={label}
            className="w-56 h-56 sm:w-64 sm:h-64 block object-contain"
          />
        ) : (
          <div className="w-56 h-56 sm:w-64 sm:h-64 flex items-center justify-center text-xs text-neutral-500">
            Generating QR…
          </div>
        )}
      </div>
      <p className="text-xs text-neutral-500 dark:text-neutral-400 text-center max-w-xs">
        {label}
      </p>
    </div>
  );
}
