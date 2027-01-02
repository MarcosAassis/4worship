import React, { useContext, useState } from 'react';
import { Check, X, Send, Music, Users, Calendar, Clock, MapPin, ClipboardList, Copy, Info, ListMusic, Lock, MoreHorizontal, Pencil, Share2, Trash2, Undo2, UserRound, UserX, Sparkles, Repeat, ChevronLeft, ChevronRight } from 'lucide-react';
import { formatDate } from '../services/dates';
import { WorshipEvent, User, Song, ScheduleMember } from '../types';
import { todayIso } from '../services/songUpdates';
import { SetlistEditor } from './SetlistEditor';
import { StepTabs } from './StepTabs';
import { hasEdits, mergeEdit } from '../services/mergeEdit';
import { AddMembers } from './AddMembers';
import { RosterList } from './RosterList';
import { AutoScheduleModal } from './AutoScheduleModal';
import { canSuggestFor } from '../services/autoSchedule';
import { usesSongs, isPresentation } from '../services/ministry';
import { MinistryKind } from './functionOptions';
import { rehearsalLabel } from '../services/rehearsal';
import { byPerson, personStatus, teamProgress } from '../services/roster';
import { shareScale } from '../services/shareScale';
import { EventEditForm } from './EventEditForm';
import { PresenceAnswer } from './PresenceAnswer';
import { Sheet } from './Sheet';
import { SummaryCard } from './SummaryCard';

interface ScheduleDetailModalProps {
  event: WorshipEvent;
  allEvents: WorshipEvent[];
  allUsers: User[];
  allSongs: Song[];
  onClose: () => void;
  initialTab?: 'summary' | 'members';
  onSaveEvent: (updatedEvent: WorshipEvent) => void;
  onPublish: (event: WorshipEvent) => void;
  /** Músico na nuvem: consulta a escala e responde só a própria presença. */
  readOnly?: boolean;
  /** Pode mexer nas músicas desta escala. Sem informar, segue readOnly. */
  canEditSetlist?: boolean;
  currentUserId?: string;
  onRespond?: (eventMemberId: string, status: 'CONFIRMED' | 'DECLINED', reason?: string) => void;
  /** Na nuvem: substituição da própria pessoa e pedidos deste culto. */
  topSlot?: React.ReactNode;
  /** Na nuvem: link e falta em cada pessoa. */
  memberExtras?: (lines: ScheduleMember[]) => React.ReactNode;
  onUnpublish?: () => void;
  /** Abre o formulário de nova escala preenchido com esta. */
  onDuplicate?: (event: WorshipEvent) => void;
  /** Excluir a escala; quem chama pede a confirmação. */
  onDelete?: (eventId: string) => void;
  /** Data de hoje no fuso da igreja: publicar antes dela não é possível. */
  today?: string;
  /** Culto já começado: o músico não responde mais. */
  started?: boolean;
  /** Fuso em que o culto começa. */
  timeZone?: string;
  /** Na nuvem: linhas da escala com pedido de substituição em aberto. */
  openRequests?: Set<string>;
  /** Na nuvem: a função de quem já tinha respondido mudou. */
  onFunctionChanged?: (memberId: string) => void;
  /** Falso na nuvem sem a migração 001600: os campos do ensaio somem. */
  rehearsal?: boolean;
}

const headerButton =
  'flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 shadow-xs hover:bg-slate-100 touch-manipulation active:scale-95';

export const ScheduleDetailModal: React.FC<ScheduleDetailModalProps> = ({
  event,
  allEvents,
  allUsers,
  allSongs,
  onClose,
  onSaveEvent,
  onPublish,
  readOnly = false,
  canEditSetlist = !readOnly,
  currentUserId,
  onRespond,
  topSlot,
  memberExtras,
  onUnpublish,
  onDuplicate,
  onDelete,
  today,
  started = false,
  timeZone,
  openRequests,
  onFunctionChanged,
  rehearsal = true,
  initialTab = 'summary',
}) => {
  const [activeTab, setActiveTab] = useState<'summary' | 'members' | 'setlist'>(initialTab);
  
  // Sem cópia local: a janela sempre mostra a escala atual de quem a abriu.
  const currentEvent = event;
  const past = Boolean(today && currentEvent.date < today);
  const type = useContext(MinistryKind);
  const songsHere = usesSongs(type, currentEvent);
  // A aba some se a finalidade mudar com ela aberta.
  const tab = activeTab === 'setlist' && !songsHere ? 'summary' : activeTab;
  const [dialog, setDialog] = useState<'menu' | 'edit' | 'presence' | null>(null);
  const [notesOpen, setNotesOpen] = useState(false);
  const [editStep, setEditStep] = useState(0);
  // Editando: `base` é a escala de quando abriu; `draft`, o que a pessoa está mudando.
  const [edit, setEdit] = useState<{ base: WorshipEvent; draft: WorshipEvent; notify: string[] } | null>(null);
  const [suggesting, setSuggesting] = useState(false);
  // Sugestão só para rascunho que ainda não começou.
  const canSuggest = !readOnly && canSuggestFor(currentEvent, timeZone);
  const canPublish = !readOnly && !past && currentEvent.status === 'DRAFT';
  // Quem não lidera (ex.: ministro do dia) não compartilha rascunho; sem isso o menu ficaria vazio.
  const hasMenu = !readOnly || currentEvent.status !== 'DRAFT';

  // A própria pessoa na equipe, liderando ou não.
  const myLines = currentEvent.members.filter((m) => m.userId === currentUserId);
  const myStatus = myLines.length ? personStatus(myLines) : null;
  const changed = myLines.filter((m) => m.previousInstrument && m.status === 'PENDING');
  const mine = myStatus && {
    id: myLines[0].id,
    roles: myLines.map((m) => m.instrument).join(', '),
    ...{
      CONFIRMED: { text: 'Confirmada', tone: 'bg-emerald-50 text-emerald-700' },
      PENDING: {
        text: readOnly && currentEvent.status === 'DRAFT' ? 'Você responde quando a escala for publicada' : 'Aguardando sua resposta',
        tone: 'bg-amber-50 text-amber-800',
      },
      DECLINED: { text: 'Você avisou que não pode', tone: 'bg-rose-50 text-rose-700' },
    }[myStatus],
    changed: changed.length
      ? `Sua função mudou: ${changed.map((m) => `${m.previousInstrument} → ${m.instrument}`).join(', ')}. Confirme de novo.`
      : '',
    // O ministro do dia vê o rascunho, mas só responde depois de publicada.
    canAnswer: Boolean(onRespond) && !started && !(readOnly && currentEvent.status === 'DRAFT'),
  };
  const MineIcon = myStatus === 'CONFIRMED' ? Check : myStatus === 'DECLINED' ? X : Clock;
  // Quem só consulta e ainda não respondeu tem os botões sempre à vista, no rodapé.
  const footerAnswer = readOnly && myStatus === 'PENDING' && Boolean(mine?.canAnswer);
  const progress = teamProgress(currentEvent.members);
  const absencesOpen = started && currentEvent.status !== 'DRAFT';
  const absences = byPerson(currentEvent.members).filter((lines) =>
    lines.some((m) => m.noShowAt && m.status !== 'DECLINED'),
  ).length;

  const membersPanel = (
    shown: WorshipEvent,
    save: (event: WorshipEvent) => void,
    functionChanged?: (memberId: string) => void,
    // Faltas e substituições gravam na hora: ficam fora da edição.
    extras?: typeof memberExtras,
  ) => (
    <div className="space-y-4">
      {canSuggest && (
        <button
          type="button"
          onClick={() => setSuggesting(true)}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-xs font-bold text-indigo-700"
        >
          <Sparkles className="h-4 w-4" /> Sugerir equipe
        </button>
      )}

      {!readOnly && (
        <AddMembers
          event={shown}
          events={allEvents}
          users={allUsers}
          today={today ?? todayIso()}
          onSave={(members) => save({ ...shown, members })}
          openRequests={openRequests}
          timeZone={timeZone}
          onFunctionChanged={functionChanged}
        />
      )}

      <RosterList
        event={shown}
        events={allEvents}
        users={allUsers}
        readOnly={readOnly}
        currentUserId={currentUserId}
        onChange={(members) => save({ ...shown, members })}
        memberExtras={extras}
        openRequests={openRequests}
        timeZone={timeZone}
        onFunctionChanged={functionChanged}
      />
    </div>
  );
  const setlistPanel = (shown: WorshipEvent, save: (event: WorshipEvent) => void) => (
    <SetlistEditor
      event={shown}
      allSongs={allSongs}
      readOnly={!canEditSetlist}
      onChange={(setlist) => save({ ...shown, setlist })}
    />
  );
  // Editar usa as mesmas etapas de quando a escala é criada.
  const editSteps = ['Detalhes', 'Equipe', ...(songsHere ? ['Músicas'] : [])];
  const step = Math.min(editStep, editSteps.length - 1);
  const changeDraft = (draft: WorshipEvent) => setEdit((now) => now && { ...now, draft });
  const notifyLater = (memberId: string) => setEdit((now) => now && { ...now, notify: [...now.notify, memberId] });
  const closeEdit = () => {
    setEdit(null);
    setDialog(null);
  };
  const cancelEdit = () => {
    if (!edit || !hasEdits(edit.base, edit.draft) || window.confirm('Sair sem salvar as mudanças?')) closeEdit();
  };
  const finishEdit = () => {
    if (!edit || !hasEdits(edit.base, edit.draft)) return closeEdit();
    if (!window.confirm('Deseja realmente alterar esta escala?')) return;
    onSaveEvent(mergeEdit(edit.base, edit.draft, currentEvent));
    [...new Set(edit.notify)].forEach((id) => onFunctionChanged?.(id));
    closeEdit();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-4xl max-h-[92dvh] sm:max-h-[88dvh] shadow-2xl overflow-hidden my-auto flex flex-col">
        
        {/* Modal Header */}
        <div className="bg-slate-50/80 px-4 sm:px-6 py-2.5 border-b border-slate-200 flex items-start justify-between flex-shrink-0">
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">{currentEvent.title}</h2>
              <span className={`text-[11px] font-bold px-2 py-0.5 rounded-md border ${
                currentEvent.status !== 'DRAFT'
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-amber-50 text-amber-800 border-amber-200'
              }`}>
                {currentEvent.status === 'PUBLISHED' ? 'Publicada' : currentEvent.status === 'COMPLETED' ? 'Concluída' : 'Rascunho'}
              </span>
              {type === 'dance' && (
                <span className="rounded-md border border-purple-200 bg-purple-50 px-2 py-0.5 text-[11px] font-bold text-purple-700">
                  {songsHere ? 'Apresentação' : 'Culto'}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500">
              <span className="flex items-center space-x-1">
                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                <span>{formatDate(currentEvent.date)}</span>
              </span>
              <span className="flex items-center space-x-1">
                <Clock className="w-3.5 h-3.5 text-slate-400" />
                <span>{currentEvent.time} {currentEvent.endTime ? `às ${currentEvent.endTime}` : ''}</span>
              </span>
            </div>
          </div>

          <div className="ml-2 flex shrink-0 gap-1.5">
            {hasMenu && (
              <button
                type="button"
                aria-label="Opções da escala"
                aria-haspopup="dialog"
                onClick={() => setDialog('menu')}
                className={headerButton}
              >
                <MoreHorizontal className="h-4 w-4" />
              </button>
            )}
            <button type="button" onClick={onClose} aria-label="Fechar" className={headerButton}>
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Abas */}
        <div className="flex-shrink-0 border-b border-slate-200 bg-white px-4 py-2 sm:px-6">
          <div className="flex gap-1 overflow-x-auto scrollbar-none py-0.5">
            {(
              [
                ['summary', 'Resumo', ClipboardList],
                ['members', `Equipe (${byPerson(currentEvent.members).length})`, Users],
                ...(songsHere ? ([['setlist', `Repertório (${currentEvent.setlist.length})`, Music]] as const) : []),
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                aria-pressed={tab === id}
                onClick={() => setActiveTab(id)}
                className={`flex min-h-10 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-2 text-xs sm:px-3 font-bold transition touch-manipulation sm:flex-none ${
                  tab === id
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <Icon className="hidden h-4 w-4 sm:block" />
                <span>{label}</span>
              </button>
            ))}
          </div>

        </div>

        {/* Modal Body Content */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-4 flex-1">
          
          {tab === 'members' && membersPanel(currentEvent, onSaveEvent, onFunctionChanged, memberExtras)}
          {tab === 'setlist' && setlistPanel(currentEvent, onSaveEvent)}

          {/* Aba de abertura: só leitura, para todos. */}
          {tab === 'summary' && (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {readOnly && canEditSetlist && songsHere && (
                <SummaryCard icon={ListMusic} title="Escolher as músicas" onClick={() => setActiveTab('setlist')} wide>
                  {currentEvent.leaderId === currentUserId
                    ? 'Você é o ministro do dia. Monte o repertório deste culto.'
                    : 'Você pode montar o repertório desta escala.'}
                </SummaryCard>
              )}
              {mine && (
                <SummaryCard
                  icon={MineIcon}
                  title="Minha presença"
                  tone={mine.tone}
                  onClick={mine.canAnswer ? () => setDialog('presence') : undefined}
                  wide
                >
                  <span className="font-semibold">{mine.text}</span> · {mine.roles}
                  {mine.changed && <span className="mt-1 block font-semibold text-amber-800">{mine.changed}</span>}
                  {started && <span className="block">Já começou: {readOnly ? 'fale com a liderança para mudar.' : 'ajuste na aba Equipe.'}</span>}
                </SummaryCard>
              )}
              {currentEvent.generalNotes?.trim() && (
                <SummaryCard icon={Info} title="Observações" expanded={notesOpen} onClick={() => setNotesOpen(!notesOpen)} wide>
                  <span className={notesOpen ? 'block whitespace-pre-line' : 'line-clamp-1'}>{currentEvent.generalNotes}</span>
                </SummaryCard>
              )}
              {rehearsalLabel(currentEvent) && (
                <SummaryCard icon={Repeat} title="Ensaio">
                  {rehearsalLabel(currentEvent)}
                </SummaryCard>
              )}
              {currentEvent.location?.trim() && (
                <SummaryCard icon={MapPin} title="Local">
                  {currentEvent.location}
                </SummaryCard>
              )}
              {currentEvent.leaderName && (
                <SummaryCard icon={UserRound} title="Ministro do dia">
                  {currentEvent.leaderName}
                </SummaryCard>
              )}
              <SummaryCard icon={Users} title="Equipe" onClick={() => setActiveTab('members')}>
                {progress.text}
                {progress.declined > 0 && (
                  <span className="font-semibold text-rose-700">
                    {' '}· {progress.declined} {progress.declined === 1 ? 'recusa' : 'recusas'}
                  </span>
                )}
                {progress.total > 0 && (
                  <span aria-hidden className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                    <span className="block h-full rounded-full bg-emerald-500" style={{ width: `${(progress.confirmed / progress.total) * 100}%` }} />
                  </span>
                )}
              </SummaryCard>
              {!readOnly && memberExtras && (
                <SummaryCard
                  icon={absencesOpen ? UserX : Lock}
                  title="Faltas"
                  tone={absencesOpen ? 'bg-rose-50 text-rose-700' : 'bg-slate-100 text-slate-500'}
                  disabled={!absencesOpen}
                  onClick={() => setActiveTab('members')}
                >
                  {!absencesOpen
                    ? currentEvent.status === 'DRAFT'
                      ? 'Disponível depois de publicar e o culto começar.'
                      : 'Libera quando o culto começar.'
                    : absences
                      ? `${absences} ${absences === 1 ? 'falta registrada' : 'faltas registradas'}`
                      : 'Registrar quem faltou sem avisar.'}
                </SummaryCard>
              )}
              {topSlot && <div className="min-w-0 sm:col-span-2">{topSlot}</div>}
            </div>
          )}

        </div>

        {/* Rodapé fixo: a ação principal (publicar ou responder) */}
        <div className="flex-shrink-0 space-y-2 border-t border-slate-200 bg-slate-50 px-4 py-3 sm:px-6">
          {footerAnswer && mine && (
            <div className="space-y-2 text-xs">
              {mine.changed && (
                <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-2 font-semibold text-amber-800">
                  {mine.changed}
                </p>
              )}
              <p className="flex items-start gap-1.5 font-bold text-slate-900">
                <MineIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span className="min-w-0 break-words">Sua escala: {mine.roles} · aguardando sua resposta</span>
              </p>
              <PresenceAnswer key={mine.id} onRespond={(status, reason) => onRespond?.(mine.id, status, reason)} />
            </div>
          )}

          {!readOnly && past && currentEvent.status === 'DRAFT' && <p className="text-xs font-semibold text-slate-500">Data passada: não dá para publicar.</p>}

          {!footerAnswer && (
            <div className="flex gap-2 sm:justify-end">
              <button
                onClick={onClose}
                className={`min-h-11 flex-1 rounded-xl px-3 text-xs sm:px-5 font-bold transition touch-manipulation active:scale-95 sm:flex-none ${
                  canPublish
                    ? 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                    : 'bg-indigo-600 text-white shadow-sm hover:bg-indigo-700'
                }`}
              >
                Concluir & Fechar
              </button>
              {canPublish && (
                <button
                  onClick={() => onPublish(currentEvent)}
                  className="flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs sm:px-5 font-bold text-white shadow-xs transition touch-manipulation hover:bg-emerald-700 active:scale-95 sm:flex-none"
                >
                  <Send className="h-3.5 w-3.5" />
                  Publicar escala
                </button>
              )}
            </div>
          )}
        </div>

      </div>
      {dialog === 'menu' && hasMenu && (
        <Sheet label="Opções da escala" title="Opções da escala" onClose={() => setDialog(null)}>
          <div className="safe-area-pb min-h-0 overflow-y-auto p-2">
            {(
              [
                [Share2, 'Compartilhar no WhatsApp', () => shareScale(type, currentEvent)],
                !readOnly && [
                  Pencil,
                  'Editar',
                  () => {
                    // Começa na etapa do que a pessoa estava vendo.
                    setEditStep(tab === 'members' ? 1 : tab === 'setlist' ? 2 : 0);
                    setEdit({ base: currentEvent, draft: currentEvent, notify: [] });
                    setDialog('edit');
                  },
                ],
                !readOnly && onDuplicate && [Copy, 'Duplicar', () => onDuplicate(currentEvent)],
                !readOnly && onUnpublish && currentEvent.status !== 'DRAFT' && [Undo2, 'Voltar para rascunho', onUnpublish],
                !readOnly && onDelete && [Trash2, 'Excluir', () => onDelete(currentEvent.id)],
              ] as const
            ).map(
              (option) =>
                option && (
                  <button
                    key={option[1]}
                    type="button"
                    onClick={() => {
                      setDialog(null);
                      option[2]();
                    }}
                    className={`flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-semibold hover:bg-slate-100 ${
                      option[1] === 'Excluir' ? 'text-rose-700' : 'text-slate-800'
                    }`}
                  >
                    {React.createElement(option[0], { className: 'h-4 w-4 shrink-0' })}
                    {option[1]}
                  </button>
                ),
            )}
          </div>
        </Sheet>
      )}
      {dialog === 'edit' && !readOnly && edit && (
        <Sheet full label="Editar escala" title="Editar escala" onClose={cancelEdit}>
          <StepTabs steps={editSteps} current={step} onSelect={setEditStep} />
          <div key={step} className="min-h-0 flex-1 overflow-y-auto p-4">
            {step === 0 && (
              <EventEditForm
                event={edit.draft}
                users={allUsers}
                today={today}
                rehearsal={rehearsal}
                onSave={changeDraft}
              />
            )}
            {step === 1 && membersPanel(edit.draft, changeDraft, notifyLater)}
            {step === 2 && setlistPanel(edit.draft, changeDraft)}
          </div>
          <div className="safe-area-pb shrink-0 space-y-1.5 border-t border-slate-200 bg-slate-50 px-3 pt-2 pb-3 text-xs">
            <p className="text-center text-[11px] text-slate-500">As mudanças só são salvas ao concluir.</p>
            <div className="flex items-center gap-2">
              {step > 0 && (
                <button
                  type="button"
                  onClick={() => setEditStep(step - 1)}
                  className="flex min-h-11 items-center gap-1 rounded-xl px-3 font-bold text-slate-600 hover:bg-slate-100"
                >
                  <ChevronLeft className="h-4 w-4" /> Voltar
                </button>
              )}
              {step < editSteps.length - 1 && (
                <button
                  type="button"
                  onClick={() => setEditStep(step + 1)}
                  className="ml-auto flex min-h-11 items-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50 px-3 font-bold text-indigo-700"
                >
                  Próximo <ChevronRight className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                onClick={finishEdit}
                className={`flex min-h-11 items-center gap-1.5 rounded-xl bg-indigo-600 px-4 font-bold text-white hover:bg-indigo-700 ${
                  step < editSteps.length - 1 ? '' : 'ml-auto'
                }`}
              >
                <Check className="h-4 w-4" /> Concluir
              </button>
            </div>
          </div>
        </Sheet>
      )}
      {dialog === 'presence' && mine?.canAnswer && (
        <Sheet label="Minha presença" title="Minha presença" onClose={() => setDialog(null)}>
          <div className="safe-area-pb min-h-0 space-y-3 overflow-y-auto p-4">
            <p className="text-xs text-slate-700">
              <span className="font-bold">{mine.text}</span> · {mine.roles}
            </p>
            <PresenceAnswer
              onRespond={(status, reason) => {
                onRespond?.(mine.id, status, reason);
                setDialog(null);
              }}
            />
          </div>
        </Sheet>
      )}
      {suggesting && canSuggest && (
        <AutoScheduleModal
          targets={[edit?.draft ?? currentEvent]}
          events={allEvents}
          users={allUsers}
          timeZone={timeZone}
          onApply={(updated) => updated.forEach(edit ? changeDraft : onSaveEvent)}
          onClose={() => setSuggesting(false)}
        />
      )}
    </div>
  );
};
