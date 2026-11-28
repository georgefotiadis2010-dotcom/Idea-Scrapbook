import { useEffect, useRef } from 'react';

export interface WaveformVisualizerProps {
  analyser?: AnalyserNode | null;
  stream?: MediaStream | null;
  isActive?: boolean;
  barCount?: number;
  height?: number;
  className?: string;
}

function drawRoundedPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
): void {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
  ctx.fill();
}

export function WaveformVisualizer({
  analyser,
  stream,
  isActive = true,
  barCount = 36,
  height = 56,
  className = '',
}: WaveformVisualizerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const smoothedBarsRef = useRef<Float32Array>(new Float32Array(barCount));

  useEffect(() => {
    if (smoothedBarsRef.current.length !== barCount) {
      smoothedBarsRef.current = new Float32Array(barCount);
    }
  }, [barCount]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) {
      return;
    }

    let ownedAudioContext: AudioContext | null = null;
    let ownedSource: MediaStreamAudioSourceNode | null = null;
    let activeAnalyser: AnalyserNode | null = analyser ?? null;

    if (!activeAnalyser && stream && isActive && typeof window !== 'undefined') {
      const AudioCtx =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        try {
          ownedAudioContext = new AudioCtx();
          if (ownedAudioContext.state === 'suspended') {
            void ownedAudioContext.resume();
          }
          ownedSource = ownedAudioContext.createMediaStreamSource(stream);
          activeAnalyser = ownedAudioContext.createAnalyser();
          activeAnalyser.fftSize = 128;
          activeAnalyser.smoothingTimeConstant = 0.72;
          ownedSource.connect(activeAnalyser);
        } catch {
          activeAnalyser = null;
        }
      }
    }

    const freqData = activeAnalyser
      ? new Uint8Array(activeAnalyser.frequencyBinCount)
      : new Uint8Array(0);
    const timeData = activeAnalyser
      ? new Uint8Array(activeAnalyser.fftSize)
      : new Uint8Array(0);

    let cssWidth = container.clientWidth || 280;
    let rafId = 0;

    const syncCanvasResolution = () => {
      cssWidth = Math.max(120, container.clientWidth || 280);
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      canvas.width = Math.round(cssWidth * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${cssWidth}px`;
      canvas.style.height = `${height}px`;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    };

    syncCanvasResolution();

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        syncCanvasResolution();
      });
      resizeObserver.observe(container);
    }

    const renderFrame = () => {
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        return;
      }

      ctx.clearRect(0, 0, cssWidth, height);

      const bars = smoothedBarsRef.current;
      let rmsEnergy = 0;

      if (activeAnalyser && isActive) {
        activeAnalyser.getByteFrequencyData(freqData);
        activeAnalyser.getByteTimeDomainData(timeData);

        let sumSquares = 0;
        for (let i = 0; i < timeData.length; i += 1) {
          const normalized = (timeData[i] - 128) / 128;
          sumSquares += normalized * normalized;
        }
        rmsEnergy = Math.min(1, Math.sqrt(sumSquares / Math.max(1, timeData.length)) * 2.6);
      }

      const gap = Math.max(2.5, Math.min(4.5, cssWidth / (barCount * 3.2)));
      const totalGap = gap * (barCount - 1);
      const barWidth = Math.max(2, (cssWidth - totalGap) / barCount);
      const minBarHeight = Math.max(4, height * 0.1);
      const maxBarHeight = height - 4;
      const centerY = height / 2;

      const gradient = ctx.createLinearGradient(0, 0, cssWidth, height);
      gradient.addColorStop(0, '#EF4444');
      gradient.addColorStop(0.55, '#FF453A');
      gradient.addColorStop(1, '#FF7D45');

      const usefulBins = Math.max(1, Math.floor(freqData.length * 0.72));

      for (let i = 0; i < barCount; i += 1) {
        let target = 0.06;

        if (activeAnalyser && isActive && freqData.length > 0) {
          // Focus mostly on speech/instrument frequency bands with symmetric visual weighting.
          const centerOffset = Math.abs(i - (barCount - 1) / 2) / ((barCount - 1) / 2 || 1);
          const binIndex = Math.min(
            usefulBins - 1,
            Math.floor((i / barCount) * usefulBins)
          );
          const freqNorm = freqData[binIndex] / 255;
          const shaped = Math.max(freqNorm * 0.85, rmsEnergy * (1 - centerOffset * 0.35));
          target = Math.min(1, Math.max(0.08, Math.pow(shaped, 0.88)));
        }

        const prev = bars[i] ?? 0.06;
        const smoothing = target > prev ? 0.34 : 0.16;
        const current = prev + (target - prev) * smoothing;
        bars[i] = current;

        const barH = minBarHeight + current * (maxBarHeight - minBarHeight);
        const x = i * (barWidth + gap);
        const y = centerY - barH / 2;

        ctx.globalAlpha = isActive ? 0.42 + current * 0.58 : 0.25;
        ctx.fillStyle = gradient;
        drawRoundedPill(ctx, x, y, barWidth, barH, barWidth / 2);
      }

      ctx.globalAlpha = 1;
      rafId = window.requestAnimationFrame(renderFrame);
    };

    rafId = window.requestAnimationFrame(renderFrame);

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      try {
        ownedSource?.disconnect();
      } catch {
        // Ignore cleanup errors.
      }
      if (ownedAudioContext) {
        void ownedAudioContext.close().catch(() => undefined);
      }
    };
  }, [analyser, barCount, height, isActive, stream]);

  return (
    <div
      ref={containerRef}
      className={`w-full overflow-hidden select-none ${className}`}
      style={{ height }}
    >
      <canvas ref={canvasRef} className="block w-full h-full" />
    </div>
  );
}
