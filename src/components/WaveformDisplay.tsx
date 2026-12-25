import { useEffect, useRef } from 'react';
import { radioAudio } from '../lib/audio';

interface WaveformDisplayProps {
  source: 'local' | 'remote' | 'idle';
  active: boolean;
  label: string;
  accent?: 'orange' | 'emerald' | 'neutral';
  height?: number;
}

export function WaveformDisplay({
  source,
  active,
  label,
  accent = 'orange',
  height = 68,
}: WaveformDisplayProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const levelRef = useRef(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const barCount = 40;
    const smoothed = new Float32Array(barCount);

    const draw = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      if (rect.width > 0 && (canvas.width !== Math.round(rect.width * dpr) || canvas.height !== Math.round(rect.height * dpr))) {
        canvas.width = Math.round(rect.width * dpr);
        canvas.height = Math.round(rect.height * dpr);
      }

      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      const isDark = document.documentElement.classList.contains('dark');
      const midY = h / 2;
      const gap = w / barCount;
      const barW = Math.max(2 * dpr, gap * 0.44);

      const { level, samples } =
        source === 'idle' || !active
          ? { level: 0, samples: null }
          : radioAudio.getWaveformAndLevel(source);

      levelRef.current = levelRef.current * 0.72 + level * 0.28;

      const activeColor =
        accent === 'emerald'
          ? '#10B981'
          : accent === 'orange'
            ? '#EA580C'
            : isDark
              ? '#D4D4D8'
              : '#3F3F46';
      const restColor = isDark ? 'rgba(161, 161, 170, 0.22)' : 'rgba(82, 82, 91, 0.22)';

      for (let i = 0; i < barCount; i++) {
        let target = 0.04;
        if (active && samples && samples.length > 0) {
          const sampleIdx = Math.floor((i / barCount) * samples.length);
          const amp = Math.abs((samples[sampleIdx] - 128) / 128);
          target = Math.max(0.06, Math.min(0.95, amp * 2.4 + levelRef.current * 0.2));
        }
        smoothed[i] = smoothed[i] * 0.6 + target * 0.4;

        const barH = Math.max(3 * dpr, smoothed[i] * (h * 0.84));
        const x = i * gap + (gap - barW) / 2;
        const y = midY - barH / 2;

        ctx.fillStyle = active && smoothed[i] > 0.09 ? activeColor : restColor;
        ctx.beginPath();
        ctx.roundRect(x, y, barW, barH, barW / 2);
        ctx.fill();
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [source, active, accent]);

  return (
    <div className="w-full">
      <div className="flex items-center justify-between text-xs text-neutral-500 dark:text-neutral-400 mb-2">
        <span>{label}</span>
        <span className="font-mono tabular-nums">
          {active ? (source === 'remote' ? 'RX Live' : 'TX Live') : 'Standby'}
        </span>
      </div>
      <div
        className="w-full rounded-xl bg-neutral-100/80 dark:bg-[#101215] border border-neutral-200 dark:border-neutral-800/90 px-3 py-1.5 overflow-hidden"
        style={{ height }}
      >
        <canvas ref={canvasRef} className="w-full h-full block" aria-label={label} />
      </div>
    </div>
  );
}
