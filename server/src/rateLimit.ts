import { Request } from 'express';

const WINDOW_MS = 15 * 60 * 1000;
const MAX_REQUESTS = 30;
const SWEEP_MS = 60 * 1000;
const hits = new Map<string, { count: number; resetAt: number }>();

/**
 * Quantos proxies reversos confiáveis existem na frente da API.
 * Produção (Render): 1. Local: 0, e o X-Forwarded-For é ignorado.
 */
export function trustProxyHops(): number {
  const configured = Number(process.env.TRUST_PROXY_HOPS?.trim() || NaN);
  if (Number.isInteger(configured) && configured >= 0) return configured;
  return process.env.NODE_ENV === 'production' ? 1 : 0;
}

/** Usa o req.ip do Express, que só lê o X-Forwarded-For dos proxies confiáveis. */
export function clientIp(req: Request): string {
  return req.ip || req.socket.remoteAddress || 'unknown';
}

let nextSweepAt = 0;

/** Remove janelas vencidas, para o mapa não crescer sem limite. */
function sweepExpired(now: number) {
  if (now < nextSweepAt) return;
  nextSweepAt = now + SWEEP_MS;
  for (const [key, entry] of hits) {
    if (now > entry.resetAt) hits.delete(key);
  }
}

export function consumeRateLimit(key: string, maxRequests = MAX_REQUESTS): boolean {
  const now = Date.now();
  sweepExpired(now);
  const current = hits.get(key);
  if (!current || now > current.resetAt) {
    hits.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return true;
  }
  if (current.count >= maxRequests) return false;
  current.count += 1;
  return true;
}

export function rateLimitSize(): number {
  return hits.size;
}

export function resetRateLimit(): void {
  hits.clear();
  nextSweepAt = 0;
}
