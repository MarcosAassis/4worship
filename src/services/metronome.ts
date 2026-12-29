// Contas do metrônomo. O som fica em components/Metronome.tsx.

export const MIN_BPM = 30;
export const MAX_BPM = 240;

export const clampBpm = (value: number) => Math.min(MAX_BPM, Math.max(MIN_BPM, Math.round(value) || MIN_BPM));

/** Junta um toque aos anteriores (em ms). Uma pausa de mais de 2 s recomeça a contagem. */
export function addTap(taps: number[], now: number): number[] {
  const last = taps.at(-1);
  return last === undefined || now - last > 2000 ? [now] : [...taps, now].slice(-5);
}

/** BPM pela média dos intervalos; com um toque só, ainda não há. */
export function tapBpm(taps: number[]): number | undefined {
  if (taps.length < 2) return undefined;
  return clampBpm((60_000 * (taps.length - 1)) / (taps[taps.length - 1] - taps[0]));
}

export interface Beat {
  time: number;
  /** Posição no compasso, a partir de 0. */
  beat: number;
}

/**
 * Batidas a agendar até `now + lookahead` (em segundos do relógio do áudio). Se o aparelho atrasou,
 * as que já passaram não saem todas de uma vez: a contagem recomeça de agora.
 */
export function dueBeats(next: Beat, now: number, lookahead: number, bpm: number, beatsPerBar: number) {
  const due: Beat[] = [];
  let time = Math.max(next.time, now);
  let beat = next.beat % beatsPerBar;
  while (time < now + lookahead) {
    due.push({ time, beat });
    time += 60 / bpm;
    beat = (beat + 1) % beatsPerBar;
  }
  return { due, next: { time, beat } };
}
