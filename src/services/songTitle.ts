const NOISE = /ao vivo|\blive\b|\bfeat\b|\bft\b|\bpart\b|participa|ac[uú]stic|playback|vers[aã]o|remaster|\bbonus\b/i;

/** "Ousado Amor (Ao Vivo)", "Leão - Ao Vivo" e "Fé feat. Fulano" viram só o nome da música. */
export function cleanTitle(title: string): string {
  return title
    .replace(/[([][^)\]]*[)\]]/g, (part) => (NOISE.test(part) ? ' ' : part))
    .split(/\s[-–—]\s/)
    .filter((part, index) => index === 0 || !NOISE.test(part))
    .join(' - ')
    .replace(/\s(feat|ft|part)\b\.?\s.*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

