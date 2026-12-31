// Página do link de confirmação (/#rsvp=<código>). Funciona sem login.
// Abrir a página não responde nada: a resposta só sai no toque de um botão.
import React, { useCallback, useEffect, useState } from 'react';
import { Calendar, Clock, MapPin, Repeat, UserCheck } from 'lucide-react';
import { CifraClubButton } from '../components/CifraClubButton';
import { apiUrl } from '../services/apiBase';
import { safeHttpUrl } from '../services/cifraClub';
import { DEFAULT_TIME_ZONE, formatDate, hasStarted } from '../services/dates';
import { formatKey } from '../services/musicKeys';
import logo from '../assets/4worship-horizontal-clara.svg';
import logoDark from '../assets/4worship-horizontal-escura.svg';
import { rehearsalLabel } from '../services/rehearsal';

const URL_BASE = import.meta.env.VITE_SUPABASE_URL ?? '';
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '';

interface Invite {
  organization_name: string;
  church_name: string | null;
  member_name: string;
  instrument: string;
  status: 'PENDING' | 'CONFIRMED' | 'DECLINED';
  /** Só com a migração 001200. */
  ministry_type?: string;
  /** Só com a migração 001000. */
  previous_instrument?: string | null;
  event: {
    title: string;
    date: string;
    time: string;
    end_time: string | null;
    location: string;
    leader_name: string;
    time_zone: string;
    purpose?: string;
    /** Só com a migração 001600. */
    rehearsal_date?: string | null;
    rehearsal_time?: string | null;
    rehearsal_location?: string | null;
  };
  setlist: { title: string; artist: string; key: string; cifra_club_url: string | null; youtube_url: string | null }[];
}

// Sem a biblioteca de login: nada da sessão de quem usa este aparelho entra aqui.
async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const response = await fetch(`${URL_BASE}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
  if (!response.ok) throw new Error(name);
  return response.json();
}

type Page = { kind: 'loading' | 'invalid' | 'offline' } | { kind: 'ready'; invite: Invite };

export default function PublicRsvp({ token }: { token: string }) {
  const [page, setPage] = useState<Page>({ kind: 'loading' });
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    setPage({ kind: 'loading' });
    try {
      const result = await rpc<{ ok: boolean } & Invite>('view_rsvp', { p_token: token });
      setPage(result.ok ? { kind: 'ready', invite: result } : { kind: 'invalid' });
    } catch {
      setPage({ kind: 'offline' });
    }
  }, [token]);

  useEffect(() => void load(), [load]);

  const respond = async (status: 'CONFIRMED' | 'DECLINED') => {
    if (page.kind !== 'ready' || busy) return;
    // A tela pode ter ficado aberta até depois do início.
    if (hasStarted(page.invite.event, page.invite.event.time_zone)) return setPage({ ...page });
    setBusy(true);
    setMessage(null);
    try {
      // A função pode ter mudado com a página aberta: mostra antes de aceitar a resposta.
      const current = await rpc<{ ok: boolean } & Invite>('view_rsvp', { p_token: token });
      if (!current.ok) return setPage({ kind: 'invalid' });
      if (current.instrument !== page.invite.instrument) {
        setPage({ kind: 'ready', invite: current });
        setDeclining(false);
        return setMessage('Sua função mudou. Confira e responda de novo.');
      }
      const result = await rpc<{ ok: boolean }>('respond_rsvp', {
        p_token: token,
        p_status: status,
        p_reason: status === 'DECLINED' ? reason.trim() : null,
      });
      if (!result.ok) return setPage({ kind: 'invalid' });
      setPage({ kind: 'ready', invite: { ...current, status, previous_instrument: null } });
      setDeclining(false);
      setMessage(status === 'CONFIRMED' ? 'Presença confirmada. Obrigado!' : 'Resposta registrada. Obrigado por avisar.');
      if (status === 'DECLINED') {
        // Só um aviso no celular da liderança; a resposta já está gravada.
        void fetch(apiUrl('/api/push/notify'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ kind: 'rsvp_link_declined', token }),
        }).catch(() => undefined);
      }
    } catch {
      setMessage('Sua resposta não foi registrada. Confira a conexão e tente de novo.');
    } finally {
      setBusy(false);
    }
  };

  const dark = document.documentElement.classList.contains('dark');
  const shell = (children: React.ReactNode) => (
    <main className="mx-auto max-w-lg space-y-4 px-4 py-6">
      <img src={dark ? logoDark : logo} alt="4worship" className="mx-auto h-10 w-auto" />
      {children}
      <p className="text-center text-xs text-slate-500">
        <a className="underline" href="/privacidade" target="_blank" rel="noreferrer">Política de privacidade</a>
      </p>
    </main>
  );
  const card = 'rounded-2xl border border-slate-200 bg-white p-5 shadow-xs';

  if (page.kind === 'loading') return shell(<p className="text-center text-sm text-slate-500">Carregando a escala…</p>);
  if (page.kind === 'invalid') {
    return shell(
      <div className={`${card} text-center`} role="alert">
        <h1 className="text-base font-bold text-slate-900">Este link não vale mais</h1>
        <p className="mt-2 text-sm text-slate-600">
          Ele pode ter vencido, sido cancelado, a escala mudou ou o horário já passou. Fale com a liderança.
        </p>
      </div>,
    );
  }
  if (page.kind === 'offline') {
    return shell(
      <div className={`${card} space-y-3 text-center`} role="alert">
        <p className="text-sm text-slate-700">Não foi possível abrir a escala agora.</p>
        <button onClick={() => void load()} className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white">
          Tentar de novo
        </button>
      </div>,
    );
  }

  const { invite } = page;
  const { event } = invite;
  const started = hasStarted(event, event.time_zone);
  const rehearsal = rehearsalLabel({
    rehearsalDate: event.rehearsal_date ?? undefined,
    rehearsalTime: event.rehearsal_time ?? undefined,
    rehearsalLocation: event.rehearsal_location ?? undefined,
  });
  const presentation = invite.ministry_type === 'dance' && event.purpose === 'presentation';
  const otherZone = event.time_zone !== Intl.DateTimeFormat().resolvedOptions().timeZone;
  return shell(
    <>
      <header className="text-center">
        <p className="text-xs font-extrabold uppercase tracking-wider text-indigo-700">
          {invite.church_name?.trim() || invite.organization_name}
        </p>
        <h1 className="mt-1 text-xl font-extrabold text-slate-900">{event.title}</h1>
        <p className="mt-1 text-sm text-slate-600">
          Olá, <strong>{invite.member_name}</strong>. Sua função: <strong>{invite.instrument}</strong>.
        </p>
      </header>

      {invite.previous_instrument && invite.status === 'PENDING' && (
        <p role="status" className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-center text-sm font-semibold text-amber-900">
          Sua função mudou: {invite.previous_instrument} → {invite.instrument}.{!started && ' Confirme de novo.'}
        </p>
      )}

      <div className={`${card} space-y-2 text-sm text-slate-700`}>
        <p className="flex items-center gap-2"><Calendar className="h-4 w-4 text-indigo-600" />{formatDate(event.date)}</p>
        <p className="flex items-center gap-2">
          <Clock className="h-4 w-4 text-indigo-600" />
          {event.time}{event.end_time ? ` às ${event.end_time}` : ''}
          {otherZone && <span className="text-xs text-slate-500">({(event.time_zone || DEFAULT_TIME_ZONE).split('/').pop()?.replace('_', ' ')})</span>}
        </p>
        {event.location && <p className="flex items-center gap-2"><MapPin className="h-4 w-4 text-indigo-600" />{event.location}</p>}
        {event.leader_name && <p className="flex items-center gap-2"><UserCheck className="h-4 w-4 text-indigo-600" />{event.leader_name}</p>}
        {rehearsal && (
          <p className="flex items-start gap-2 font-semibold">
            <Repeat className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
            <span className="min-w-0 break-words">Ensaio: {rehearsal}</span>
          </p>
        )}
      </div>

      <div className={`${card} space-y-3 text-center`}>
        <p className="text-sm font-bold text-slate-900">
          {invite.status === 'CONFIRMED'
            ? 'Sua presença está confirmada.'
            : invite.status === 'DECLINED'
              ? 'Você avisou que não pode ir.'
              : started
                ? 'Sem resposta registrada.'
                : `Você vai poder servir ${presentation ? 'nesta apresentação' : 'neste culto'}?`}
        </p>
        {started ? (
          <p className="text-sm text-slate-600">
            {presentation ? 'A apresentação' : 'O culto'} já começou: a resposta não pode mais ser alterada. Se precisar, fale com a liderança.
          </p>
        ) : declining ? (
          <div className="space-y-2 text-left">
            <label className="block text-xs font-bold text-slate-700" htmlFor="rsvp-reason">
              Motivo (só a liderança e você veem)
            </label>
            <textarea
              id="rsvp-reason"
              rows={3}
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-sm text-slate-900"
            />
            <div className="flex justify-end gap-2">
              <button onClick={() => setDeclining(false)} className="px-3 py-2 text-sm font-semibold text-slate-600">
                Voltar
              </button>
              <button
                disabled={busy || !reason.trim()}
                onClick={() => respond('DECLINED')}
                className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-40"
              >
                Enviar recusa
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              disabled={busy || invite.status === 'CONFIRMED'}
              onClick={() => respond('CONFIRMED')}
              className="flex-1 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white disabled:opacity-40"
            >
              Confirmar presença
            </button>
            <button
              disabled={busy || invite.status === 'DECLINED'}
              onClick={() => setDeclining(true)}
              className="flex-1 rounded-xl border border-rose-200 bg-white px-4 py-3 text-sm font-bold text-rose-700 disabled:opacity-40"
            >
              Não posso
            </button>
          </div>
        )}
        {message && <p role="status" className="text-sm font-semibold text-slate-700">{message}</p>}
      </div>

      {invite.setlist.length > 0 && (
        <div className={`${card} space-y-3`}>
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-600">
            {presentation ? 'Músicas' : 'Repertório'}
          </h2>
          {invite.setlist.map((song, index) => (
            <div key={index} className="space-y-1.5 border-t border-slate-100 pt-3 first:border-0 first:pt-0">
              <p className="text-sm font-bold text-slate-900">
                {index + 1}. {song.title} <span className="font-normal text-slate-500">· {song.artist}</span>
              </p>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-md bg-indigo-50 px-2 py-0.5 font-bold text-indigo-700">
                  Tom: {formatKey(song.key)}
                </span>
                <CifraClubButton
                  song={{ title: song.title, artist: song.artist, cifraClubUrl: song.cifra_club_url ?? undefined }}
                  tone={song.key}
                />
                {safeHttpUrl(song.youtube_url ?? undefined) && (
                  <a href={safeHttpUrl(song.youtube_url!)} target="_blank" rel="noreferrer" className="font-semibold text-rose-700">
                    ▶ YouTube
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </>,
  );
}
