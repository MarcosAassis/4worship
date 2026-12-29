// Excluir a própria conta (LGPD). Fica no topo do app: apagar uma igreja no meio do caminho
// troca a tela de baixo e não pode fechar esta janela.
import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { CONTACT_EMAIL } from '../config/legal';
import { loadBilling, renews, RENEWAL_WARNING, syncBilling } from './billing';
import { photoFiles, removePhotoFiles } from './db';
import { isMissing } from './TermsGate';
import { errorMessage, supabase } from './supabase';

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
    // Depois de apagada a igreja, ninguém mais teria permissão para apagar as fotos dela.
    if (name === 'delete_organization') {
      const { data } = await supabase!.from('members').select('id').eq('organization_id', church.id);
      const files = await Promise.all((data ?? []).map((m) => photoFiles(church.id, m.id as string)));
      await removePhotoFiles(files.flat());
    }
    const { error: failure } = await supabase!.rpc(name, args);
    setBusy(false);
    if (failure) return setError(errorMessage(failure));
    if (name === 'delete_organization') syncBilling();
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
        <p className="text-xs text-slate-500">Ninguém mais nesta igreja tem conta para receber a administração.</p>
      )}
      <details>
        <summary className="cursor-pointer text-xs font-bold text-rose-700">Apagar a igreja</summary>
        <div className="mt-2 space-y-2">
          <p className="text-xs text-slate-500">
            Apaga a equipe, as músicas e as escalas para todo mundo, e cancela a assinatura, se houver. Não dá para desfazer. Digite o nome da igreja
            exatamente como está: <strong>{church.name}</strong>
          </p>
          <input value={typed} onChange={(e) => setTyped(e.target.value)} aria-label={`Nome de ${church.name}`} className={field} />
          <button
            type="button"
            disabled={typed !== church.name || busy}
            onClick={() => void call('delete_organization', { p_organization_id: church.id, p_confirm_name: typed })}
            className={danger}
          >
            Apagar a igreja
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
}: {
  userId: string;
  email: string;
  /** Grava o que estiver pendente antes. */
  flush: () => Promise<unknown>;
  onChurchChanged: () => void;
  onDeleted: () => Promise<void>;
  onClose: () => void;
}) {
  const [password, setPassword] = useState('');
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [churches, setChurches] = useState<Church[]>([]);
  const [solved, setSolved] = useState(false);
  const [pays, setPays] = useState(false);

  // Quem paga a assinatura de alguma igreja é avisado antes.
  useEffect(() => {
    void (async () => {
      const { data } = await supabase!.from('members').select('organization_id').eq('user_id', userId).eq('role', 'ADMIN');
      const all = await Promise.all((data ?? []).map((row) => loadBilling(row.organization_id as string)));
      setPays(all.some((billing) => billing?.is_payer && renews(billing)));
    })();
  }, [userId]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (typed.trim().toLowerCase() !== email.toLowerCase()) {
      return setError('O e-mail digitado não é o da sua conta.');
    }
    setBusy(true);
    setError(null);
    setSolved(false);
    try {
      const login = await supabase!.auth.signInWithPassword({ email, password });
      if (login.error) {
        return setError(login.error.code === 'invalid_credentials' ? 'Senha incorreta.' : errorMessage(login.error));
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
      // O servidor só exclui com um login por senha feito há menos de 5 minutos (o de agora há pouco).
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
              Você é a única pessoa administradora em {churches.length > 1 ? 'igrejas' : 'uma igreja'}. Antes de excluir
              a conta, passe a administração para alguém ou apague a igreja.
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
            <label className="block text-xs font-bold text-slate-700">
              Sua senha
              <input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={`${field} mt-1`} />
            </label>
            <label className="block text-xs font-bold text-slate-700">
              Digite o seu e-mail ({email})
              <input type="email" required autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} className={`${field} mt-1`} />
            </label>
            {error && <p role="alert" className="text-xs font-semibold text-rose-700">{error}</p>}
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" onClick={onClose} disabled={busy} className="rounded-xl px-4 py-2 text-xs font-semibold text-slate-600">
                Cancelar
              </button>
              <button type="submit" disabled={busy} className={danger}>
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
