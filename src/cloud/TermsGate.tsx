// Aceite dos termos: no cadastro e uma vez para quem já tinha conta.
import React, { useCallback, useEffect, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { TermsCheckbox } from '../components/TermsCheckbox';
import { TERMS_VERSION } from '../config/legal';
import { endIfDeleted, errorMessage, supabase } from './supabase';

type Status = 'checking' | 'needed' | 'ok';

/** Banco ainda sem a migração: a tabela ou a função não existem, e o app segue sem pedir o aceite. */
export const isMissing = (error: { code?: string } | null) =>
  ['PGRST202', 'PGRST205', '42P01', '42883'].includes(error?.code ?? '');

async function accept(): Promise<{ ok: true } | { ok: false; error: { code?: string; message?: string } }> {
  const { error } = await supabase!.rpc('accept_terms', { p_version: TERMS_VERSION });
  // A conta foi excluída em outro aparelho: encerra a sessão que sobrou aqui.
  if (error?.message === 'not_authenticated') await supabase!.auth.signOut({ scope: 'local' });
  return !error || isMissing(error) ? { ok: true } : { ok: false, error };
}

export function useTerms(user: User | undefined) {
  const [result, setResult] = useState<{ userId: string; status: Status } | null>(null);
  const userId = user?.id;
  const signedVersion = user?.user_metadata?.terms_version as string | undefined;

  useEffect(() => {
    if (!userId) return;
    let stale = false;
    const done = (status: Status) => !stale && setResult({ userId, status });
    void (async () => {
      const { data, error } = await supabase!.from('terms_acceptances').select('version').eq('version', TERMS_VERSION);
      // Sem resposta do banco (ou sem a tabela) ninguém fica trancado fora.
      if (error || data.length) return done('ok');
      // Conta que não existe mais vai para o login, não para o aceite.
      if (await endIfDeleted()) return;
      // Marcou a caixa no cadastro: grava agora, que já existe sessão.
      if (signedVersion === TERMS_VERSION && (await accept()).ok) return done('ok');
      done('needed');
    })().catch(() => done('ok'));
    return () => {
      stale = true;
    };
  }, [userId]);

  const acceptNow = useCallback(async () => {
    const outcome = await accept();
    if (outcome.ok === false) return errorMessage(outcome.error);
    if (userId) setResult({ userId, status: 'ok' });
    return null;
  }, [userId]);

  const status: Status = result && result.userId === userId ? result.status : 'checking';
  return { status, acceptNow };
}

export function TermsGate({
  onAccept,
  onLogout,
  onDeleteAccount,
}: {
  onAccept: () => Promise<string | null>;
  onLogout: () => void;
  onDeleteAccount: () => void;
}) {
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#0c1222] px-4 py-10 text-white">
      <form
        className="w-full max-w-md space-y-4 rounded-3xl border border-white/10 bg-white/[0.04] p-6"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError(await onAccept().catch(errorMessage));
          setBusy(false);
        }}
      >
        <h1 className="text-xl font-extrabold tracking-tight">Antes de continuar</h1>
        <p className="text-sm text-white/70">
          Precisamos do seu aceite dos Termos de uso e da Política de privacidade do 4worship.
        </p>
        <TermsCheckbox checked={checked} onChange={setChecked} />
        {error && <p role="alert" className="text-xs font-semibold text-rose-300">{error}</p>}
        <button
          type="submit"
          disabled={!checked || busy}
          className="w-full rounded-2xl bg-indigo-500 py-3 text-sm font-bold text-white disabled:opacity-50"
        >
          Aceitar e continuar
        </button>
        <div className="flex flex-wrap justify-between gap-2 text-xs font-semibold text-white/50">
          <button type="button" onClick={onLogout} className="py-1 hover:text-white">Sair da conta</button>
          <button type="button" onClick={onDeleteAccount} className="py-1 hover:text-rose-300">Excluir minha conta</button>
        </div>
      </form>
    </div>
  );
}

