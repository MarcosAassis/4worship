// Acesso ao Supabase com o login de quem fez o pedido. O servidor não usa a chave
// secret/service_role: as regras de acesso do banco valem para ele também.

export interface SupabaseConfig {
  url: string;
  key: string;
}

/** Chave que ignora as regras de acesso: recusada por engano de configuração. */
function isSecretKey(key: string): boolean {
  if (key.startsWith('sb_secret_')) return true;
  const payload = key.split('.')[1];
  if (!payload) return false;
  try {
    return JSON.parse(Buffer.from(payload, 'base64url').toString()).role === 'service_role';
  } catch {
    return false;
  }
}

export function supabaseConfig(): SupabaseConfig | null {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim().replace(/\/$/, '');
  const key = (process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY || '').trim();
  if (!url || !key || isSecretKey(key)) return null;
  return { url, key };
}

export interface SupabaseResponse<T = any> {
  ok: boolean;
  status: number;
  data: T;
}

export async function supabaseFetch<T = any>(
  config: SupabaseConfig,
  token: string | null,
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<SupabaseResponse<T>> {
  const headers: Record<string, string> = { apikey: config.key, 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(config.url + path, {
    method: init.method ?? 'GET',
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: AbortSignal.timeout(10_000),
  });
  const text = await response.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    // Resposta que não é JSON conta como falha.
    return { ok: false, status: response.status, data: null as T };
  }
  return { ok: response.ok, status: response.status, data: data as T };
}

/** O próprio Supabase confere a assinatura e a validade do login. */
export async function verifyUser(config: SupabaseConfig, token: string): Promise<{ id: string } | null> {
  const response = await supabaseFetch<{ id?: string }>(config, token, '/auth/v1/user');
  return response.ok && typeof response.data?.id === 'string' ? { id: response.data.id } : null;
}
