// Conectar uma conta Google a quem já tem conta (Meu perfil → Integrações e conta).
import React, { useEffect, useRef, useState } from 'react';
import { GoogleButton } from '../components/GoogleButton';
import { errorMessage, linkGoogle, supabase } from './supabase';

interface Identity {
  identity_id: string;
  id: string;
  user_id: string;
  provider: string;
  identity_data?: { email?: string };
}

interface Account {
  email: string;
  identities: Identity[];
  hasPassword: boolean;
}

const field =
  'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20';

/** O que o resumo do cartão mostra; `hidden`: não há o que oferecer a esta conta. */
export type GoogleStatus = 'hidden' | 'loading' | 'error' | 'connected' | 'disconnected';

export const GoogleLink: React.FC<{
  userId: string;
  /** O projeto tem o login com Google ligado. */
  available: boolean;
  /** Voltando do Google, com a mensagem se não deu certo. */
  returned?: { error: string | null };
  /** Grava o que estiver pendente antes de sair da página. */
  flush: () => Promise<unknown>;
  onStatus?: (status: GoogleStatus) => void;
}> = ({ userId, available, returned, flush, onStatus }) => {
  const [account, setAccount] = useState<Account | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(returned?.error ?? null);
  const [disconnected, setDisconnected] = useState(false);
  const section = useRef<HTMLElement>(null);

  const load = async () => {
    setLoadError(null);
    // Do servidor, e não da sessão guardada: o vínculo pode ter mudado em outro aparelho.
    const [user, password] = await Promise.all([supabase!.auth.getUser(), supabase!.rpc('has_password')]);
    const failure = user.error ?? password.error;
    if (failure || !user.data.user) return setLoadError(errorMessage(failure));
    setAccount({
      email: user.data.user.email ?? '',
      identities: (user.data.user.identities ?? []) as Identity[],
      hasPassword: Boolean(password.data),
    });
  };

  useEffect(() => void load(), []);

  // Voltar do Google pelo "Voltar" do celular pode trazer a tela como estava: destrava o botão.
  useEffect(() => {
    const restored = (e: PageTransitionEvent) => {
      if (e.persisted) setBusy(false);
    };
    window.addEventListener('pageshow', restored);
    return () => window.removeEventListener('pageshow', restored);
  }, []);

  // O resultado fica no fim de uma janela comprida: rola até ele.
  const loaded = Boolean(account || loadError);
  useEffect(() => {
    if (returned && loaded) section.current?.scrollIntoView({ block: 'center' });
  }, [loaded]);

  const google = account?.identities.filter((i) => i.provider === 'google') ?? [];
  // Sem o Google no projeto, só quem já está conectado vê a seção.
  const hidden = !available && !google.length && !returned;
  const status: GoogleStatus = hidden
    ? 'hidden'
    : loadError
      ? 'error'
      : !account
        ? 'loading'
        : google.length
          ? 'connected'
          : 'disconnected';
  useEffect(() => onStatus?.(status), [status]);
  if (hidden) return null;

  const connect = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy || !account) return;
    if (!password) return setError('Digite a sua senha.');
    setBusy(true);
    setError(null);
    setDisconnected(false);
    try {
      await flush();
      // Uma sessão esquecida aberta não basta para conectar o Google de outra pessoa.
      const login = await supabase!.auth.signInWithPassword({ email: account.email, password });
      if (login.error) {
        setBusy(false);
        return setError(login.error.code === 'invalid_credentials' ? 'Senha incorreta.' : errorMessage(login.error));
      }
      const failure = await linkGoogle(userId);
      if (failure) {
        setError(failure);
        setBusy(false);
      }
    } catch (failure) {
      setError(errorMessage(failure));
      setBusy(false);
    }
  };

  const disconnect = async (identity: Identity) => {
    const address = identity.identity_data?.email;
    const same = address?.toLowerCase() === account!.email.toLowerCase();
    const question = `Desconectar ${address ?? 'o Google'}? Você passa a entrar com e-mail e senha.${
      same ? ' Como o e-mail é o mesmo desta conta, usar “Entrar com Google” conecta de novo.' : ''
    }`;
    if (!confirm(question)) return;
    setBusy(true);
    setError(null);
    const { error: failure } = await supabase!.auth.unlinkIdentity(identity);
    if (failure) setError(errorMessage(failure));
    else {
      setDisconnected(true);
      // A sessão guardada passa a mostrar as formas de entrar de agora.
      await supabase!.auth.refreshSession();
    }
    await load();
    setBusy(false);
  };

  return (
    <section ref={section} aria-label="Conta Google" className="space-y-2">
      <p className="text-sm font-bold text-slate-900">Conta Google</p>

      {!account && !loadError && <p className="text-xs text-slate-500">Carregando…</p>}
      {loadError && (
        <div className="space-y-2">
          <p role="alert" className="text-xs font-semibold text-rose-700">{loadError}</p>
          <button type="button" onClick={() => void load()} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700">
            Tentar de novo
          </button>
        </div>
      )}

      {returned && !returned.error && google.length > 0 && !disconnected && (
        <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
          Conta Google conectada. Agora você também pode usar “Entrar com Google”.
        </p>
      )}
      {disconnected && (
        <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
          Conta Google desconectada.
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">{error}</p>
      )}

      {google.map((identity) => (
        <div key={identity.identity_id} className="space-y-2">
          <p className="text-xs text-slate-600">
            Conectada: <strong className="break-all">{identity.identity_data?.email ?? 'conta Google'}</strong>
          </p>
          {account!.hasPassword && account!.identities.length > 1 ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void disconnect(identity)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Desconectar
            </button>
          ) : (
            <p className="text-xs text-slate-500">É por ela que você entra nesta conta, então não dá para desconectar.</p>
          )}
        </div>
      ))}

      {account && !google.length && available && (
        <>
          <p className="text-xs text-slate-500">
            Para também entrar com o Google, mesmo que o e-mail dele seja outro. Conecte só uma conta Google sua: quem
            tiver acesso a ela entra nesta conta.
          </p>
          {!account.hasPassword ? (
            <p className="text-xs text-slate-500">
              Antes, crie uma senha: saia da conta e toque em “Esqueci a senha”.
            </p>
          ) : !asking ? (
            <GoogleButton
              onClick={() => {
                setError(null);
                setAsking(true);
              }}
            >
              Conectar conta Google
            </GoogleButton>
          ) : (
            <form onSubmit={connect} className="space-y-2">
              <label className="block text-xs font-bold text-slate-700">
                Para continuar, digite a sua senha do 4worship
                <input type="password" autoFocus autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={`${field} mt-1`} />
              </label>
              <div className="flex flex-wrap gap-2">
                <button type="submit" disabled={busy} className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50">
                  {busy ? 'Aguarde…' : 'Continuar para o Google'}
                </button>
                <button type="button" disabled={busy} onClick={() => setAsking(false)} className="rounded-xl px-4 py-2 text-xs font-semibold text-slate-600">
                  Cancelar
                </button>
              </div>
            </form>
          )}
        </>
      )}
    </section>
  );
};
