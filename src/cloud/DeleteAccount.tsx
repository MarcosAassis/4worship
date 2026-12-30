// Excluir a própria conta (LGPD). Fica no topo do app: apagar um ministério no meio do caminho
// troca a tela de baixo e não pode fechar esta janela.
import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { CONTACT_EMAIL } from '../config/legal';
import { GoogleButton } from '../components/GoogleButton';
import { loadBilling, renews, RENEWAL_WARNING, syncBilling } from './billing';
import { churchAdminList, churchPhotoFiles, myChurches, photoFiles, removePhotoFiles } from './db';
import { isMissing } from './TermsGate';
import { errorMessage, recentGoogleLogin, startGoogle, supabase } from './supabase';

interface Church {
  id: string;
  name: string;
  people: { id: string; name: string }[];
}

const field =
  'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20';
const danger = 'rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50';

async function churchesToSolve(list: { id: string; name: string }[], userId: string): Promise<Church[]> {
  return Promise.all(
    list.map(async (church) => {
      const { data } = await supabase!.from('members').select('*').eq('organization_id', church.id).order('name');
      const people = (data ?? []).filter((m) => m.user_id && m.user_id !== userId && !m.removed_at);
      return { ...church, people: people.map((m) => ({ id: m.id as string, name: m.name as string })) };
    }),
  );
}

const ChurchChoice: React.FC<{ church: Church; onSolved: () => void }> = ({ church, onSolved }) => {
  const [person, setPerson] = useState('');
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const call = async (name: string, args: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    const { error: failure } = await supabase!.rpc(name, args);
    if (failure) {
      setBusy(false);
      return setError(errorMessage(failure));
    }
    if (name === 'delete_organization') {
      // Só depois de o ministério sair: o banco libera os arquivos dele para quem o apagou.
      await removePhotoFiles(await churchPhotoFiles(church.id));
      syncBilling();
    }
    setBusy(false);
    onSolved();
  };

  return (
    <fieldset className="space-y-3 rounded-xl border border-slate-200 p-3">
      <legend className="px-1 text-sm font-bold text-slate-900">{church.name}</legend>
      {church.people.length > 0 ? (
        <div className="space-y-2">
          <label className="block text-xs font-bold text-slate-700">
            Passar a administração para
            <select value={person} onChange={(e) => setPerson(e.target.value)} className={`${field} mt-1`}>
              <option value="">Escolha a pessoa</option>
              {church.people.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </label>
          <button
            type="button"
            disabled={!person || busy}
            onClick={() => void call('set_member_role', { p_member_id: person, p_role: 'ADMIN' })}
            className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            Tornar administrador(a)
          </button>
        </div>
      ) : (
        <p className="text-xs text-slate-500">Ninguém mais neste ministério tem conta para receber a administração.</p>
      )}
      <details>
        <summary className="cursor-pointer text-xs font-bold text-rose-700">Apagar o ministério</summary>
        <div className="mt-2 space-y-2">
          <p className="text-xs text-slate-500">
            Apaga a equipe, as músicas e as escalas para todo mundo, e cancela a assinatura, se houver. Não dá para desfazer. Digite o nome do ministério
            exatamente como está: <strong>{church.name}</strong>
          </p>
          <input value={typed} onChange={(e) => setTyped(e.target.value)} aria-label={`Nome de ${church.name}`} className={field} />
          <button
            type="button"
            disabled={typed !== church.name || busy}
            onClick={() => void call('delete_organization', { p_organization_id: church.id, p_confirm_name: typed })}
            className={danger}
          >
            Apagar o ministério
          </button>
        </div>
      </details>
      {error && <p role="alert" className="text-xs font-semibold text-rose-700">{error}</p>}
    </fieldset>
  );
};

export function DeleteAccountDialog({
  userId,
  email,
  flush,
  onChurchChanged,
  onDeleted,
  onClose,
  identities,
  returned,
}: {
  userId: string;
  email: string;
  /** Grava o que estiver pendente antes. */
  flush: () => Promise<unknown>;
  onChurchChanged: () => void;
  onDeleted: () => Promise<void>;
  onClose: () => void;
  /** Formas de entrar da conta ('email', 'google'). */
  identities: string[];
  /** Voltando do Google, aonde a pessoa foi para confirmar quem é. */
  returned?: { confirmed?: boolean; error?: string };
}) {
  // Quem tem senha confirma com ela; quem só entra pelo Google confirma entrando de novo por lá.
  const [method, setMethod] = useState<'checking' | 'password' | 'google' | 'unavailable' | 'failed'>('checking');
  const [confirmed, setConfirmed] = useState(false);

  // Voltar do Google pelo "Voltar" do celular pode trazer a tela como estava: destrava os botões.
  useEffect(() => {
    const restored = (e: PageTransitionEvent) => {
      if (e.persisted) setBusy(false);
    };
    window.addEventListener('pageshow', restored);
    return () => window.removeEventListener('pageshow', restored);
  }, []);
  const [password, setPassword] = useState('');
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(returned?.error ?? null);
  const [churches, setChurches] = useState<Church[]>([]);
  const [solved, setSolved] = useState(false);
  const [pays, setPays] = useState(false);
  /** Igrejas (não ministérios) que ficam sem administrador com esta exclusão. undefined: conferindo. */
  const [orphaned, setOrphaned] = useState<string[] | undefined>(undefined);
  const [unchecked, setUnchecked] = useState(false);

  useEffect(() => {
    void (async () => {
      const mine = ((await myChurches()) ?? []).filter((c) => c.role === 'ADMIN');
      const lists = await Promise.all(mine.map((c) => churchAdminList(c.id)));
      setOrphaned(mine.filter((_, i) => lists[i].admins.filter((a) => a.role === 'ADMIN').length === 1).map((c) => c.name));
    })().catch(() => {
      setOrphaned([]);
      setUnchecked(true);
    });
  }, [userId]);

  // Quem paga a assinatura de algum ministério é avisado antes.
  useEffect(() => {
    void (async () => {
      const { data } = await supabase!.from('members').select('organization_id').eq('user_id', userId).eq('role', 'ADMIN');
      const all = await Promise.all((data ?? []).map((row) => loadBilling(row.organization_id as string)));
      setPays(all.some((billing) => billing?.is_payer && renews(billing)));
    })();
  }, [userId]);

  useEffect(() => {
    void (async () => {
      const { data, error: failure } = await supabase!.rpc('has_password');
      // Banco sem a migração: só dá para excluir pelo app com login por senha.
      if (failure) {
        return setMethod(!isMissing(failure) ? 'failed' : identities.includes('email') ? 'password' : 'unavailable');
      }
      if (data) return setMethod('password');
      setConfirmed(Boolean(returned?.confirmed) || (await recentGoogleLogin()));
      setMethod('google');
    })();
  }, [userId]);

  const reconfirm = async () => {
    setBusy(true);
    setError(null);
    await flush();
    const failure = await startGoogle({ deleteUserId: userId }, email);
    if (failure) {
      setError(failure);
      setBusy(false);
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (typed.trim().toLowerCase() !== email.toLowerCase()) {
      return setError('O e-mail digitado não é o da sua conta.');
    }
    setBusy(true);
    setError(null);
    setSolved(false);
    try {
      if (method === 'password') {
        const login = await supabase!.auth.signInWithPassword({ email, password });
        if (login.error) {
          return setError(login.error.code === 'invalid_credentials' ? 'Senha incorreta.' : errorMessage(login.error));
        }
      }
      await flush();
      // Os nomes dos arquivos são lidos antes: com a conta excluída, a lista não existe mais.
      const mine = await supabase!.from('members').select('id, organization_id').eq('user_id', userId);
      const photos = (await Promise.all((mine.data ?? []).map((m) => photoFiles(m.organization_id, m.id)))).flat();
      const { error: failure } = await supabase!.rpc('delete_my_account', { p_confirm_email: typed });
      if (!failure) {
        // A sessão deste aparelho ainda vale por instantes e é quem enviou os arquivos.
        await removePhotoFiles(photos);
        syncBilling();
        return await onDeleted();
      }
      if (failure.message === 'not_authenticated') return await onDeleted();
      // O servidor só exclui com um login feito há menos de 5 minutos.
      if (failure.message === 'reauth_required' && method === 'google') {
        setConfirmed(false);
        return setError('Por segurança, confirme com o Google de novo.');
      }
      if (failure.message === 'reauth_required') {
        setPassword('');
        return setError('Por segurança, digite a senha de novo e tente outra vez. Se continuar, saia da conta, entre e repita.');
      }
      if (failure.message === 'confirmation_mismatch') return setError('O e-mail digitado não é o da sua conta.');
      if (failure.message === 'last_admin') {
        return setChurches(await churchesToSolve(JSON.parse(failure.details), userId));
      }
      setError(
        isMissing(failure)
          ? `A exclusão pelo app ainda não está disponível. Peça pelo e-mail ${CONTACT_EMAIL}.`
          : errorMessage(failure),
      );
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[55] overflow-y-auto bg-slate-900/70 p-3 text-left"
      role="dialog"
      aria-modal="true"
      aria-labelledby="excluir-conta"
    >
      <div className="mx-auto my-6 w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
        <div className="flex items-center justify-between gap-3">
          <h2 id="excluir-conta" className="text-base font-bold text-slate-900">Excluir minha conta</h2>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Fechar" className="rounded-xl border border-slate-200 p-1.5 text-slate-500">
            <X className="h-4 w-4" />
          </button>
        </div>

        {churches.length > 0 ? (
          <>
            <p className="text-xs text-slate-600">
              Você é a única pessoa administradora em {churches.length > 1 ? 'ministérios' : 'um ministério'}. Antes de excluir
              a conta, passe a administração para alguém ou apague o ministério.
            </p>
            {churches.map((church) => (
              <ChurchChoice
                key={church.id}
                church={church}
                onSolved={() => {
                  setChurches((list) => list.filter((c) => c.id !== church.id));
                  setSolved(true);
                  onChurchChanged();
                }}
              />
            ))}
          </>
        ) : (
          <form onSubmit={submit} className="space-y-3">
            {solved && (
              <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
                Pronto. Agora confirme a exclusão da conta.
              </p>
            )}
            <p className="text-xs leading-relaxed text-slate-600">
              Isso é definitivo. Seus dados pessoais, disponibilidade e participação em cultos futuros são apagados.
              Nos cultos que já aconteceram, fica apenas “Conta excluída”.{' '}
              <a className="font-bold underline" href="/privacidade" target="_blank" rel="noreferrer">Saiba mais</a>
            </p>
            {pays && (
              <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
                {RENEWAL_WARNING}
              </p>
            )}
            {Boolean(orphaned?.length) && (
              <p role="alert" className="break-words rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
                Você é a única pessoa administradora {orphaned!.length > 1 ? 'das igrejas' : 'da igreja'}: {orphaned!.join(', ')}.
                Ao excluir a conta, {orphaned!.length > 1 ? 'elas serão desfeitas' : 'ela será desfeita'} e os ministérios voltam
                a ser independentes, sem perder os dados. Para evitar, torne outra pessoa administradora na visão da igreja.
              </p>
            )}
            {unchecked && (
              <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
                Não deu para conferir se você é a única pessoa administradora de uma igreja. Se for, ela será desfeita e os
                ministérios voltam a ser independentes, sem perder os dados.
              </p>
            )}
            {method === 'checking' && <p className="text-xs text-slate-500">Carregando…</p>}
            {method === 'failed' && (
              <p role="alert" className="text-xs font-semibold text-rose-700">
                Sem resposta do servidor. Feche e tente de novo.
              </p>
            )}
            {method === 'unavailable' && (
              <p role="alert" className="text-xs font-semibold text-rose-700">
                A exclusão pelo app ainda não está disponível para contas do Google. Peça pelo e-mail {CONTACT_EMAIL}.
              </p>
            )}
            {method === 'password' && (
              <label className="block text-xs font-bold text-slate-700">
                Sua senha
                <input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={`${field} mt-1`} />
              </label>
            )}
            {method === 'google' && !confirmed && (
              <div className="space-y-2">
                <p className="text-xs text-slate-600">
                  Para excluir, confirme que é você entrando de novo com o Google ({email}). Depois, digite o seu e-mail.
                </p>
                <GoogleButton disabled={busy} onClick={() => void reconfirm()}>
                  Confirmar com Google
                </GoogleButton>
              </div>
            )}
            {method === 'google' && confirmed && (
              <p role="status" className="text-xs font-semibold text-emerald-700">
                Identidade confirmada com o Google.
              </p>
            )}
            {(method === 'password' || (method === 'google' && confirmed)) && (
              <label className="block text-xs font-bold text-slate-700">
                Digite o seu e-mail ({email})
                <input type="email" required autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} className={`${field} mt-1`} />
              </label>
            )}
            {error && <p role="alert" className="text-xs font-semibold text-rose-700">{error}</p>}
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" onClick={onClose} disabled={busy} className="rounded-xl px-4 py-2 text-xs font-semibold text-slate-600">
                Cancelar
              </button>
              <button type="submit" disabled={busy || !orphaned || !(method === 'password' || (method === 'google' && confirmed))} className={danger}>
                {busy ? 'Aguarde…' : 'Excluir definitivamente'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>,
    document.body,
  );
}
