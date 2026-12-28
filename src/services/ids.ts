/** UUID v4. Usa getRandomValues porque randomUUID não existe em http na rede local. */
export function uuid(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (n) => n.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Na nuvem os ids são UUID; no modo local mantém o formato antigo. */
export function newId(prefix: string): string {
  return import.meta.env.VITE_SUPABASE_URL
    ? uuid()
    : `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}
