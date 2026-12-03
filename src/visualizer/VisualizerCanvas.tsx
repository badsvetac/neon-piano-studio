import { useEffect, useRef } from 'react';
import type { AudioEngineAPI } from '../types/audio';
import type { KeyboardRangeId } from '../types/music';
import { CanvasRenderer } from './CanvasRenderer';

export interface VisualizerCanvasProps {
  range: KeyboardRangeId;
  audioEngine?: AudioEngineAPI | null;
  className?: string;
}

/**
 * Pure HTML5 Canvas 2D piano visualizer component (Rousseau / Kassia / MIDIVisualizer style).
 * Zero React re-renders per frame: reads realtimeBus and Zustand state imperatively
 * inside requestAnimationFrame, with DPR-scaled ResizeObserver sizing.
 */
export function VisualizerCanvas({
  range,
  audioEngine = null,
  className,
}: VisualizerCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<CanvasRenderer | null>(null);
  const initialRangeRef = useRef<KeyboardRangeId>(range);
  const initialAudioRef = useRef<AudioEngineAPI | null>(audioEngine);

  // Create renderer once, wire ResizeObserver + requestAnimationFrame loop
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const renderer = new CanvasRenderer(
      canvas,
      initialRangeRef.current,
      initialAudioRef.current,
    );
    rendererRef.current = renderer;

    const syncSize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
      renderer.resize(rect.width, rect.height, dpr);
    };

    syncSize();

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver((entries) => {
        const entry = entries[0];
        const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
        if (entry?.contentRect) {
          renderer.resize(entry.contentRect.width, entry.contentRect.height, dpr);
        } else {
          syncSize();
        }
      });
      resizeObserver.observe(container);
    }

    const handleWindowResize = () => syncSize();
    window.addEventListener('resize', handleWindowResize);

    let rafId = 0;
    let disposed = false;

    const loop = (nowMs: number) => {
      if (disposed) return;
      renderer.renderFrame(nowMs);
      rafId = window.requestAnimationFrame(loop);
    };
    rafId = window.requestAnimationFrame(loop);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleWindowResize);
      resizeObserver?.disconnect();
      renderer.dispose();
      rendererRef.current = null;
    };
  }, []);

  // Update keyboard geometry range without resetting RAF or particles
  useEffect(() => {
    initialRangeRef.current = range;
    rendererRef.current?.setRange(range);
  }, [range]);

  // Update AudioEngine reference cleanly
  useEffect(() => {
    initialAudioRef.current = audioEngine;
    rendererRef.current?.setAudioEngine(audioEngine);
  }, [audioEngine]);

  const wrapperClass = className
    ? `relative w-full h-full overflow-hidden ${className}`
    : 'relative w-full h-full overflow-hidden';

  return (
    <div ref={containerRef} className={wrapperClass}>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="block w-full h-full select-none pointer-events-none"
      />
    </div>
  );
}
