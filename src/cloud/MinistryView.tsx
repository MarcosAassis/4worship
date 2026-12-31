// Um ministério visto pela igreja: escalas, repertório e equipe, só para leitura.
import React, { useEffect, useState } from 'react';
import { ArrowLeft, CalendarDays, Eye, Music2, Users } from 'lucide-react';
import { Avatar } from '../components/Avatar';
import { SongCover } from '../components/SongCover';
import { cifraClubLink, safeHttpUrl } from '../services/cifraClub';
import { formatDate, todayIn } from '../services/dates';
import { roleLabels } from '../services/ministry';
import { searchText } from '../services/songMedia';
import type { AttendanceStatus, MinistryType } from '../types';
import * as api from './db';
import { errorMessage } from './supabase';

type Tab = 'escalas' | 'repertorio' | 'equipe';

const card = 'rounded-2xl border border-slate-200 bg-white p-4';
const linkStyle = 'inline-flex min-h-11 items-center text-xs font-bold text-teal-700 underline dark:text-teal-300';

const STATUS: Record<AttendanceStatus, { label: string; className: string }> = {
  CONFIRMED: { label: 'Confirmou', className: 'bg-emerald-50 text-emerald-800' },
  PENDING: { label: 'Sem resposta', className: 'bg-amber-50 text-amber-800' },
  DECLINED: { label: 'Não vai', className: 'bg-rose-50 text-rose-700' },
};

const clock = (time?: string | null) => time?.slice(0, 5) ?? '';

const SongLine: React.FC<{ song: api.ViewSong; detail?: string }> = ({ song, detail }) => {
  const youtube = safeHttpUrl(song.youtube_url ?? undefined);
  const spotify = safeHttpUrl(song.spotify_url ?? undefined);
  const info = [
    song.artist,
    (song.key || song.default_key) && `Tom ${song.key || song.default_key}`,
    song.bpm && `${song.bpm} BPM`,
    song.time_signature,
    detail,
  ].filter(Boolean);
  const notes = [song.notes, song.technical_notes].filter(Boolean);
  return (
    <div className="flex gap-3">
      <SongCover song={{ coverUrl: song.cover_url ?? undefined }} />
      <div className="min-w-0 flex-1">
        <p className="break-words text-sm font-bold text-slate-900">{song.title}</p>
        <p className="break-words text-xs text-slate-500">{info.join(' · ')}</p>
        {notes.map((note, index) => (
          <p key={index} className="whitespace-pre-line break-words text-xs text-slate-600">{note}</p>
        ))}
        <p className="flex flex-wrap gap-x-4">
          <a className={linkStyle} target="_blank" rel="noopener noreferrer" href={cifraClubLink({ artist: song.artist, title: song.title, cifraClubUrl: song.cifra_club_url ?? undefined }, song.key || song.default_key || undefined)}>
            Cifra Club
          </a>
          {youtube && <a className={linkStyle} target="_blank" rel="noopener noreferrer" href={youtube}>YouTube</a>}
          {spotify && <a className={linkStyle} target="_blank" rel="noopener noreferrer" href={spotify}>Spotify</a>}
        </p>
      </div>
    </div>
  );
};

/** Uma linha por pessoa, com todas as funções dela. */
const byMember = (team: api.ViewMember[]) => [
  ...team
    .reduce((map, line) => map.set(line.member_id, [...(map.get(line.member_id) ?? []), line]), new Map<string, api.ViewMember[]>())
    .values(),
];

const EventCard: React.FC<{ event: api.ViewEvent }> = ({ event }) => {
  const [open, setOpen] = useState(false);
  const rehearsal = event.rehearsal_date
    ? [formatDate(event.rehearsal_date), clock(event.rehearsal_time), event.rehearsal_location].filter(Boolean).join(' · ')
    : '';
  const people = byMember(event.team);
  return (
    <li className={card}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="w-full text-left">
        <span className="block text-xs font-bold text-teal-700 dark:text-teal-300">
          {formatDate(event.date)} · {clock(event.time)}
          {event.end_time && ` às ${clock(event.end_time)}`}
        </span>
        <span className="block break-words text-base font-extrabold text-slate-900">{event.title}</span>
        <span className="block break-words text-xs text-slate-500">
          {[event.location, event.leader_name && `Ministro do dia: ${event.leader_name}`].filter(Boolean).join(' · ')}
        </span>
        <span className="mt-2 flex min-h-11 items-center justify-center rounded-xl bg-slate-100 text-xs font-bold text-slate-700">
          {open ? 'Fechar' : `Ver escala (${people.length} ${people.length === 1 ? 'pessoa' : 'pessoas'})`}
        </span>
      </button>
      {open && (
        <div className="mt-3 space-y-3">
          {event.description && <p className="whitespace-pre-line break-words text-xs text-slate-600">{event.description}</p>}
          {rehearsal && (
            <p className="break-words text-xs text-slate-600">
              <strong className="text-slate-900">Ensaio:</strong> {rehearsal}
            </p>
          )}
          <ul className="space-y-2">
            {people.map((lines) => (
              <li key={lines[0].member_id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2">
                <span className="min-w-0">
                  <span className="block break-words text-sm font-bold text-slate-900">{lines[0].name}</span>
                  <span className="block break-words text-xs text-slate-500">{lines.map((l) => l.instrument).join(', ')}</span>
                </span>
                {lines.some((l) => l.no_show) ? (
                  <span className="rounded-full bg-rose-50 px-2 py-1 text-[11px] font-bold text-rose-700">Faltou</span>
                ) : (
                  // Várias funções: vale a resposta que ainda pede atenção.
                  (() => {
                    const status =
                      STATUS[(['DECLINED', 'PENDING', 'CONFIRMED'] as const).find((s) => lines.some((l) => l.status === s)) ?? 'PENDING'];
                    return <span className={`rounded-full px-2 py-1 text-[11px] font-bold ${status.className}`}>{status.label}</span>;
                  })()
                )}
              </li>
            ))}
          </ul>
          {event.songs.length > 0 && (
            <div className="space-y-3">
              <p className="text-xs font-bold text-slate-700">Músicas</p>
              {[...event.songs]
                .sort((a, b) => a.position - b.position)
                .map((song) => (
                  <SongLine key={song.song_id} song={song} detail={song.lead_singer_name ? `Voz: ${song.lead_singer_name}` : undefined} />
                ))}
            </div>
          )}
          {event.general_notes && (
            <p className="whitespace-pre-line break-words text-xs text-slate-600">
              <strong className="text-slate-900">Observações:</strong> {event.general_notes}
            </p>
          )}
        </div>
      )}
    </li>
  );
};

const Schedules: React.FC<{ events: api.ViewEvent[] }> = ({ events }) => {
  const [past, setPast] = useState(false);
  const today = todayIn();
  const shown = past ? events.filter((e) => e.date < today).reverse() : events.filter((e) => e.date >= today);
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        {[false, true].map((value) => (
          <button
            key={String(value)}
            type="button"
            aria-pressed={past === value}
            onClick={() => setPast(value)}
            className={`min-h-11 rounded-xl text-xs font-bold ${past === value ? 'bg-teal-700 text-white' : 'border border-slate-200 bg-white text-slate-600'}`}
          >
            {value ? 'Anteriores' : 'Próximas'}
          </button>
        ))}
      </div>
      {!shown.length && <p className="text-sm text-slate-500">{past ? 'Nenhuma escala anterior.' : 'Nenhuma escala publicada daqui para a frente.'}</p>}
      <ul className="space-y-3">
        {shown.map((event) => (
          <EventCard key={event.id} event={event} />
        ))}
      </ul>
    </div>
  );
};

const Repertoire: React.FC<{ songs: api.MinistryViewData['songs'] }> = ({ songs }) => {
  const [query, setQuery] = useState('');
  const shown = songs.filter((s) => searchText(`${s.title} ${s.artist}`).includes(searchText(query)));
  if (!songs.length) return <p className="text-sm text-slate-500">Nenhuma música no repertório.</p>;
  return (
    <div className="space-y-3">
      <input
        type="search"
        aria-label="Buscar música"
        placeholder="Buscar música"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        className="min-h-12 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900"
      />
      <ul className="space-y-3">
        {shown.map((song) => (
          <li key={song.id} className={card}>
            <SongLine song={song} />
          </li>
        ))}
      </ul>
    </div>
  );
};

const Team: React.FC<{ data: api.MinistryViewData; type?: MinistryType }> = ({ data, type }) => {
  const roles = roleLabels(type ?? 'other');
  const today = todayIn();
  if (!data.team.length) return <p className="text-sm text-slate-500">Ninguém na equipe.</p>;
  return (
    <ul className="space-y-3">
      {data.team.map((person) => {
        const dates = (person.blocked_dates ?? []).filter((date) => date >= today);
        // Faltas vêm das escalas, da mais recente para a mais antiga.
        const missed = [...data.events].reverse().filter((e) => e.team.some((l) => l.member_id === person.id && l.no_show));
        return (
          <li key={person.id} className={`${card} space-y-2`}>
            <div className="flex items-center gap-3">
              <Avatar user={person} className="h-12 w-12 rounded-xl bg-teal-700 text-sm text-white" />
              <div className="min-w-0">
                <p className="break-words text-sm font-extrabold text-slate-900">{person.name}</p>
                <p className="break-words text-xs text-slate-500">
                  {[roles[person.role], person.instruments.join(', ')].filter(Boolean).join(' · ')}
                </p>
              </div>
            </div>
            {dates.length > 0 && (
              <div className="space-y-1">
                <p className="text-xs font-bold text-slate-700">Não pode nestes dias</p>
                <p className="flex flex-wrap gap-1">
                  {dates.map((date) => (
                    <span key={date} className="rounded-full bg-amber-50 px-2 py-1 text-[11px] font-bold text-amber-800">{formatDate(date)}</span>
                  ))}
                </p>
              </div>
            )}
            {missed.length > 0 && (
              <details className="text-xs text-slate-600">
                <summary className="flex min-h-11 cursor-pointer items-center font-bold text-rose-700">
                  {missed.length === 1 ? '1 falta' : `${missed.length} faltas`}
                </summary>
                <ul className="space-y-1">
                  {missed.map((e) => (
                    <li key={e.id} className="break-words">{formatDate(e.date)} · {e.title}</li>
                  ))}
                </ul>
              </details>
            )}
          </li>
        );
      })}
    </ul>
  );
};

export const MinistryView: React.FC<{
  ministry: { id: string; name: string };
  /** Só se sabe o tipo dos ministérios de que a conta participa. */
  type?: MinistryType;
  onBack: () => void;
}> = ({ ministry, type, onBack }) => {
  const [data, setData] = useState<api.MinistryViewData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('escalas');

  const load = () => {
    setError(null);
    api.ministryView(ministry.id).then(setData, (failure) => {
      // Deixou de poder ver: nada do que estava na tela continua.
      setData(null);
      setError(errorMessage(failure));
    });
  };
  useEffect(() => {
    window.scrollTo(0, 0);
    load();
  }, [ministry.id]);

  const repertoire = type === 'music' || type === 'dance' || Boolean(data?.songs.length);
  const tabs = [
    { id: 'escalas' as const, label: 'Escalas', icon: CalendarDays },
    ...(repertoire ? [{ id: 'repertorio' as const, label: 'Repertório', icon: Music2 }] : []),
    { id: 'equipe' as const, label: 'Equipe', icon: Users },
  ];

  return (
    <div className="min-h-screen bg-[#f6f5f2] pb-10 text-slate-900">
      <header className="bg-gradient-to-br from-teal-700 to-emerald-900 px-4 pb-4 pt-[calc(0.75rem+env(safe-area-inset-top))] text-white">
        <div className="mx-auto max-w-xl space-y-3">
          <button type="button" onClick={onBack} className="flex min-h-11 items-center gap-2 rounded-xl bg-white/15 px-3 text-xs font-bold">
            <ArrowLeft className="h-4 w-4" /> Voltar à visão da igreja
          </button>
          <h1 className="break-words text-xl font-black leading-tight">{ministry.name}</h1>
          <p className="inline-flex items-center gap-1.5 rounded-full bg-amber-300 px-3 py-1 text-xs font-extrabold text-teal-950">
            <Eye className="h-4 w-4" /> Somente leitura
          </p>
        </div>
      </header>
      <nav aria-label="Seções do ministério" className="sticky top-0 z-20 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-xl">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              aria-current={tab === id ? 'page' : undefined}
              onClick={() => setTab(id)}
              className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 border-b-4 text-xs font-bold ${
                tab === id ? 'border-teal-600 text-teal-700 dark:text-teal-300' : 'border-transparent text-slate-500'
              }`}
            >
              <Icon className="h-5 w-5" />
              {label}
            </button>
          ))}
        </div>
      </nav>
      <main className="mx-auto max-w-xl space-y-3 px-4 py-4">
        {error ? (
          <>
            <p role="alert" className="text-sm font-semibold text-rose-700">{error}</p>
            <button type="button" onClick={load} className="min-h-11 rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-700">
              Tentar de novo
            </button>
          </>
        ) : !data ? (
          <p className="text-sm text-slate-500">Carregando…</p>
        ) : tab === 'escalas' ? (
          <Schedules events={data.events} />
        ) : tab === 'repertorio' ? (
          <Repertoire songs={data.songs} />
        ) : (
          <Team data={data} type={type} />
        )}
      </main>
    </div>
  );
};
