import React, { useContext, useState } from 'react';
import { newId } from '../services/ids';
import { todayIso } from '../services/songUpdates';
import { X, Calendar, Check, ChevronLeft, ChevronRight } from 'lucide-react';
import { WorshipEvent, User, EventPurpose, SetlistSong, Song } from '../types';
import { SetlistEditor } from './SetlistEditor';
import { PurposeField } from './PurposeField';
import { MinistryKind } from './functionOptions';
import { applyChoices, unavailability, type Choice } from '../services/roster';
import { addDays, copyChoices, daysBetween, nextCopyDate } from '../services/duplicate';
import { usesSongs } from '../services/ministry';
import { MemberPicker } from './MemberPicker';
import { memberIds } from './AddMembers';
import { RehearsalFields } from './RehearsalFields';
import { missingRehearsalDate, type Rehearsal } from '../services/rehearsal';

interface NewEventModalProps {
  onClose: () => void;
  onSave: (newEvent: WorshipEvent) => void | Promise<boolean>;
  currentUser: User;
  allUsers: User[];
  organizationId: string;
  allEvents: WorshipEvent[];
  allSongs: Song[];
  /** Na nuvem: hoje no fuso da igreja. */
  today?: string;
  /** Falso na nuvem sem a migração 001600. */
  rehearsal?: boolean;
  /** Duplicar: a escala de onde vêm os dados. A cópia nasce em rascunho. */
  source?: WorshipEvent;
}

/** Próximo domingo depois de hoje, no fuso do aparelho. */
function nextSunday(): string {
  const date = new Date();
  date.setDate(date.getDate() + (7 - date.getDay()));
  return todayIso(date);
}

export const NewEventModal: React.FC<NewEventModalProps> = ({
  onClose,
  onSave,
  currentUser,
  allUsers,
  organizationId,
  allEvents,
  allSongs,
  today,
  rehearsal = true,
  source,
}) => {
  const type = useContext(MinistryKind);
  const [purpose, setPurpose] = useState<EventPurpose>(source?.purpose ?? 'service');
  const [title, setTitle] = useState(source?.title ?? 'Culto de Domingo - Noite');
  const [date, setDate] = useState(() => (source ? nextCopyDate(source.date, today ?? todayIso()) : nextSunday()));
  const [time, setTime] = useState(source?.time ?? '19:00');
  const [endTime, setEndTime] = useState(source ? source.endTime ?? '' : '21:00');
  const [location, setLocation] = useState(source?.location ?? 'Nave Principal - Altar Central');
  // Quem cria a escala não vira ministro do dia: é uma escolha.
  const [leaderId, setLeaderId] = useState(
    () => allUsers.find((u) => u.id === source?.leaderId && !u.removedAt)?.id ?? '',
  );
  const [generalNotes, setGeneralNotes] = useState(
    source
      ? source.generalNotes ?? ''
      : `${type === 'music' ? 'Passagem de som' : 'Chegada'} às 17h30. Vestimenta preto e azul.`,
  );

  // O ensaio da original acompanha o dia escolhido; depois de editado, fica como a pessoa deixou.
  const [edited, setPractice] = useState<Rehearsal | null>(null);
  const practice: Rehearsal =
    edited ??
    (source?.rehearsalDate && date
      ? {
          rehearsalDate: addDays(source.rehearsalDate, daysBetween(source.date, date)),
          rehearsalTime: source.rehearsalTime,
          rehearsalLocation: source.rehearsalLocation,
        }
      : {});

  const [saving, setSaving] = useState(false);
  const [step, setStep] = useState(0);
  // Na cópia as músicas já vêm; dá para tirar, acrescentar e reordenar.
  const [setlist, setSetlist] = useState<SetlistSong[]>(() => source?.setlist ?? []);
  const [chosen, setChosen] = useState<Choice[]>(() => (source ? copyChoices(source, allUsers) : []));
  // O mesmo id em uma nova tentativa não cria um segundo culto.
  const [eventId] = useState(() => newId('evt'));

  const draft: WorshipEvent = {
    id: '',
    organizationId,
    title,
    date,
    time,
    endTime: endTime || undefined,
    location,
    leaderId,
    leaderName: '',
    status: 'DRAFT',
    members: [],
    setlist: [],
    // Só a dança grava a finalidade: os outros ficam com o padrão do banco.
    ...(type === 'dance' && { purpose }),
    createdAt: '',
  };

  const withSongs = usesSongs(type, draft);
  const songs = withSongs ? setlist : [];
  const steps = ['Detalhes', 'Equipe', ...(withSongs ? ['Músicas'] : [])];
  // A finalidade (dança) pode tirar a etapa de músicas depois de aberta.
  const current = Math.min(step, steps.length - 1);
  // Na cópia a equipe já vem marcada: quem não pode no dia novo precisa aparecer sem abrir a lista.
  const blocked = source && date
    ? chosen.flatMap(({ userId }) => {
        const user = allUsers.find((u) => u.id === userId);
        const reason = user && unavailability(user, draft, allEvents);
        return user && reason ? [`${user.name}: ${reason.text}`] : [];
      })
    : [];

  /** O que falta na etapa Detalhes; leva a pessoa de volta para lá. */
  const detailsMissing = () => {
    const missing =
      !title.trim() || !date || !time
        ? 'Preencha título, data e horário.'
        : rehearsal && missingRehearsalDate(practice)
          ? 'Informe o dia do ensaio, ou toque em "Remover ensaio".'
          : '';
    if (missing) {
      setStep(0);
      alert(missing);
    }
    return Boolean(missing);
  };
  const goTo = (next: number) => {
    if (next === 0 || !detailsMissing()) setStep(next);
  };

  const handleSubmit = async () => {
    if (saving || detailsMissing()) return;

    const leader = allUsers.find(u => u.id === leaderId);

    const newEvent: WorshipEvent = {
      id: eventId,
      organizationId,
      title,
      date,
      time,
      endTime: endTime || undefined,
      location,
      leaderId: leader?.id ?? '',
      leaderName: leader?.name ?? '',
      status: 'DRAFT',
      generalNotes,
      members: applyChoices(chosen, allUsers, draft, memberIds),
      setlist: songs.map((item, i) => ({
        ...item,
        id: newId('set'),
        order: i + 1,
        leadSingerId: allUsers.find((u) => u.id === item.leadSingerId && !u.removedAt)?.id,
      })),
      ...(type === 'dance' && { purpose }),
      ...(rehearsal && practice.rehearsalDate ? practice : {}),
      createdAt: new Date().toISOString(),
    };

    setSaving(true);
    const ok = await onSave(newEvent);
    setSaving(false);
    if (ok !== false) onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden my-auto flex h-[92dvh] max-h-[46rem] flex-col">
        
        {/* Header */}
        <div className="bg-slate-50/90 px-5 py-4 border-b border-slate-200 flex items-center justify-between flex-shrink-0">
          <h3 className="text-sm font-bold text-slate-900 flex items-center space-x-2">
            <div className="w-7 h-7 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center">
              <Calendar className="w-4 h-4" />
            </div>
            <span>{source ? 'Duplicar escala' : 'Criar Nova Escala / Culto'}</span>
          </h3>
          <button 
            onClick={onClose} 
            className="p-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-400 hover:text-slate-700 border border-slate-200 shadow-xs transition touch-manipulation"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <ol className="flex flex-shrink-0 gap-1 border-b border-slate-200 px-3 py-2">
          {steps.map((label, i) => (
            <li key={label} className="flex-1">
              <button
                type="button"
                aria-current={i === current ? 'step' : undefined}
                onClick={() => goTo(i)}
                className={`flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl text-xs font-bold ${
                  i === current ? 'bg-indigo-600 text-white' : i < current ? 'text-indigo-700' : 'text-slate-500'
                }`}
              >
                <span className="flex h-5 w-5 items-center justify-center rounded-full border border-current text-[10px]">
                  {i < current ? <Check className="h-3 w-3" /> : i + 1}
                </span>
                {label}
              </button>
            </li>
          ))}
        </ol>

        {/* Sem <form>: o seletor de músicas tem os próprios botões. */}
        <div key={current} className="p-5 space-y-3.5 text-xs overflow-y-auto flex-1">
          {current === 0 && (
          <>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Título do Culto / Evento *</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex: Culto de Domingo - Noite, Ensaio Geral..."
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
          </div>

          {type === 'dance' && <PurposeField value={purpose} onChange={setPurpose} />}

          <div className="grid grid-cols-2 gap-3 [&>*]:min-w-0">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Data *</label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Horário de Início *</label>
              <input
                type="time"
                required
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 [&>*]:min-w-0">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Horário Término</label>
              <input
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Ministro do dia (opcional)</label>
              <select
                value={leaderId}
                onChange={(e) => setLeaderId(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 font-semibold"
              >
                <option value="">Sem ministro</option>
                {allUsers.filter(u => !u.removedAt).map(u => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Local / Templo</label>
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Ex: Templo Principal, Auditório 2..."
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
          </div>

          {rehearsal && (
            <RehearsalFields value={practice} eventDate={date} onChange={(patch) => setPractice({ ...practice, ...patch })} />
          )}

          <div>
            <label className="block font-bold text-slate-700 mb-1">Observações para a Equipe</label>
            <textarea
              rows={2}
              value={generalNotes}
              onChange={(e) => setGeneralNotes(e.target.value)}
              placeholder={`Ex: ${type === 'music' ? 'Passagem de som' : 'Chegada'} às 17h30, vestimenta padrão...`}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
          </div>

          </>
          )}

          {current === 1 && (
            <section aria-label="Equipe" className="space-y-3">
              <p className="font-bold text-slate-800">
                {chosen.length ? `${chosen.length} ${chosen.length === 1 ? 'pessoa marcada' : 'pessoas marcadas'}` : 'Marque quem vai servir (pode ficar para depois).'}
              </p>
              <MemberPicker
                users={allUsers}
                event={draft}
                events={allEvents}
                today={today ?? todayIso()}
                chosen={chosen}
                onChange={setChosen}
              />
            </section>
          )}

          {current === 2 && (
            <SetlistEditor
              event={{ ...draft, members: applyChoices(chosen, allUsers, draft, memberIds), setlist }}
              allSongs={allSongs}
              readOnly={false}
              onChange={setSetlist}
            />
          )}

          {source && current === 0 && (
            <p className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-slate-700">
              A cópia nasce como rascunho, sem confirmações. Ninguém é avisado antes de você publicar.
              {songs.length > 0 && ` ${songs.length} ${songs.length === 1 ? 'música vai junto' : 'músicas vão junto'}.`}
            </p>
          )}
          {blocked.length > 0 && (
            <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-amber-800">
              <p className="font-bold">Atenção neste dia:</p>
              {blocked.map((line) => (
                <p key={line}>{line}</p>
              ))}
            </div>
          )}

        </div>

        {/* Rodapé: criar fica sempre no mesmo lugar, em qualquer etapa. */}
        <div className="flex flex-shrink-0 items-center gap-2 border-t border-slate-200 p-3 text-xs">
          <button
            type="button"
            onClick={() => (current ? setStep(current - 1) : onClose())}
            className="flex min-h-11 items-center gap-1 rounded-xl px-3 font-bold text-slate-600 hover:bg-slate-100"
          >
            {current ? <ChevronLeft className="h-4 w-4" /> : null}
            {current ? 'Voltar' : 'Cancelar'}
          </button>
          {current < steps.length - 1 && (
            <button
              type="button"
              onClick={() => goTo(current + 1)}
              className="ml-auto flex min-h-11 items-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50 px-3 font-bold text-indigo-700"
            >
              Próximo <ChevronRight className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={handleSubmit}
            disabled={saving}
            className={`flex min-h-11 items-center gap-1.5 rounded-xl bg-indigo-600 px-4 font-bold text-white hover:bg-indigo-700 disabled:opacity-60 ${
              current < steps.length - 1 ? '' : 'ml-auto'
            }`}
          >
            <Check className="h-4 w-4" />
            {source ? 'Criar cópia' : 'Criar escala'}
          </button>
        </div>

      </div>
    </div>
  );
};
