/** Tons maiores e suas relativas menores (tabela da Fase 0.6 do plano). */
const RELATIVE_PAIRS: ReadonlyArray<readonly [major: string, minor: string]> = [
  ['C', 'Am'], ['Db', 'Bbm'], ['D', 'Bm'], ['Eb', 'Cm'], ['E', 'C#m'], ['F', 'Dm'],
  ['F#', 'D#m'], ['G', 'Em'], ['Ab', 'Fm'], ['A', 'F#m'], ['Bb', 'Gm'], ['B', 'G#m'],
];

export const MAJOR_KEYS: readonly string[] = RELATIVE_PAIRS.map(([major]) => major);
export const MINOR_KEYS: readonly string[] = RELATIVE_PAIRS.map(([, minor]) => minor);

/** Mesmo som, outro nome: aceito em dados já existentes. */
const ENHARMONICS: Record<string, string> = {
  'C#': 'Db', 'D#': 'Eb', Gb: 'F#', 'G#': 'Ab', 'A#': 'Bb',
  'A#m': 'Bbm', Dbm: 'C#m', Ebm: 'D#m', Gbm: 'F#m', Abm: 'G#m',
};

/** Nome usado na tabela para o tom; o que não for conhecido volta como veio. */
export function canonicalKey(key: string): string {
  return ENHARMONICS[key.trim()] ?? key.trim();
}

export function relativeKey(key: string): string | undefined {
  const wanted = canonicalKey(key);
  for (const [major, minor] of RELATIVE_PAIRS) {
    if (wanted === major) return minor;
    if (wanted === minor) return major;
  }
  return undefined;
}

/** Ex.: "G (relativa: Em)". */
export function formatKey(key: string): string {
  const relative = relativeKey(key);
  return relative ? `${key} (relativa: ${relative})` : key;
}
