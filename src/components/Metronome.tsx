import React, { useEffect, useRef, useState } from 'react';
import { Minus, Play, Plus, Square } from 'lucide-react';
import { addTap, clampBpm, dueBeats, MAX_BPM, MIN_BPM, tapBpm, type Beat } from '../services/metronome';

const round =
  'flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 hover:bg-slate-50';

/** Som pelo Web Audio: as batidas são agendadas no relógio do áudio, um pouco antes de tocar. */
export const Metronome: React.FC = () => {
  const [bpm, setBpm] = useState(100);
  const [beats, setBeats] = useState(4);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(-1);
  const [failed, setFailed] = useState(false);
  const audio = useRef<AudioContext | null>(null);
  const settings = useRef({ bpm, beats });
  settings.current = { bpm, beats };
  const taps = useRef<number[]>([]);

  /** iPhone (Safari 16.4+): sem isto, a chave de silencioso cala o metrônomo. */
  const session = (type: string) => {
    const nav = navigator as Navigator & { audioSession?: { type: string } };
    if (nav.audioSession) nav.audioSession.type = type;
  };

  const stop = () => {
    void audio.current?.close().catch(() => undefined);
    audio.current = null;
    session('auto');
    setPlaying(false);
    setCurrent(-1);
  };

  // Precisa sair de um toque: é o que libera o som no iPhone.
  const start = () => {
    try {
      session('playback');
      const context = new AudioContext();
      void context.resume();
      audio.current = context;
      setFailed(false);
      setPlaying(true);
    } catch {
      setFailed(true);
    }
  };

  useEffect(() => {
    const context = audio.current;
    if (!playing || !context) return;
    let next: Beat = { time: context.currentTime + 0.05, beat: 0 };
    const queue: Beat[] = [];
    const schedule = () => {
      // Em segundo plano o navegador atrasa o relógio da tela: agenda mais à frente.
      const result = dueBeats(next, context.currentTime, document.hidden ? 1.5 : 0.12, settings.current.bpm, settings.current.beats);
      next = result.next;
      for (const item of result.due) {
        const tone = context.createOscillator();
        const volume = context.createGain();
        tone.frequency.value = item.beat === 0 ? 1600 : 1000;
        volume.gain.setValueAtTime(0.6, item.time);
        volume.gain.exponentialRampToValueAtTime(0.001, item.time + 0.05);
        tone.connect(volume).connect(context.destination);
        tone.start(item.time);
        tone.stop(item.time + 0.06);
        queue.push(item);
      }
    };
    schedule();
    const timer = window.setInterval(schedule, 25);
    let frame = 0;
    const draw = () => {
      while (queue.length && queue[0].time <= context.currentTime) setCurrent(queue.shift()!.beat);
      frame = requestAnimationFrame(draw);
    };
    draw();
    return () => {
      window.clearInterval(timer);
      cancelAnimationFrame(frame);
    };
  }, [playing]);

  // Fechar a janela para o som.
  useEffect(() => stop, []);

  return (
    <div className="safe-area-pb min-h-0 space-y-4 overflow-y-auto p-4">
      <div className="flex items-center justify-center gap-4">
        <button type="button" aria-label="Diminuir 1 BPM" onClick={() => setBpm((v) => clampBpm(v - 1))} className={round}>
          <Minus className="h-5 w-5" />
        </button>
        <p className="w-24 text-center">
          <span data-testid="bpm" className="block text-5xl font-black tabular-nums text-slate-900">{bpm}</span>
          <span className="text-[11px] font-bold text-slate-500">BPM</span>
        </p>
        <button type="button" aria-label="Aumentar 1 BPM" onClick={() => setBpm((v) => clampBpm(v + 1))} className={round}>
          <Plus className="h-5 w-5" />
        </button>
      </div>
      <input
        type="range"
        aria-label="Andamento em BPM"
        min={MIN_BPM}
        max={MAX_BPM}
        value={bpm}
        onChange={(e) => setBpm(clampBpm(Number(e.target.value)))}
        className="w-full accent-indigo-600"
      />
      <div aria-hidden data-testid="beats" className="flex justify-center gap-2">
        {Array.from({ length: beats }, (_, i) => (
          <span
            key={i}
            data-on={current === i || undefined}
            className={`h-4 w-4 rounded-full ${current === i ? (i === 0 ? 'bg-amber-500' : 'bg-indigo-600') : 'bg-slate-200'}`}
          />
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-[11px] font-semibold text-slate-500">
          Tempos por compasso
          <select
            value={beats}
            onChange={(e) => setBeats(Number(e.target.value))}
            className="mt-1 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-800"
          >
            {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={() => {
            taps.current = addTap(taps.current, performance.now());
            const value = tapBpm(taps.current);
            if (value) setBpm(value);
          }}
          className="min-h-11 self-end rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 active:bg-indigo-50"
        >
          Toque o tempo
        </button>
      </div>
      <button
        type="button"
        onClick={playing ? stop : start}
        className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 text-sm font-bold text-white hover:bg-indigo-700"
      >
        {playing ? <Square className="h-4 w-4" /> : <Play className="h-4 w-4" />}
        {playing ? 'Parar' : 'Iniciar'}
      </button>
      {failed && <p role="alert" className="text-[11px] font-semibold text-rose-700">Este aparelho não conseguiu abrir o som.</p>}
      <p className="text-center text-[11px] text-slate-500">Sem som? Aumente o volume e desligue o modo silencioso.</p>
    </div>
  );
};
