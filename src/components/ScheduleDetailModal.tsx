import React, { useContext, useState } from 'react';
import { 
  X, 
  Send, 
  Music, 
  Users, 
  Calendar, 
  Clock, 
  MapPin, 
  Info,
  Sparkles,
  Repeat
} from 'lucide-react';
import { WorshipEvent, User, Song, ScheduleMember, AvailabilityPeriod } from '../types';
import { formatDate } from '../services/dates';
import { todayIso } from '../services/songUpdates';
import { SetlistEditor } from './SetlistEditor';
import { AddMembers } from './AddMembers';
import { RosterList } from './RosterList';
import { AutoScheduleModal } from './AutoScheduleModal';
import { canSuggestFor } from '../services/autoSchedule';
import { usesSongs, isPresentation } from '../services/ministry';
import { MinistryKind } from './functionOptions';
import { PurposeField } from './PurposeField';
import { RehearsalFields } from './RehearsalFields';
import { rehearsalLabel } from '../services/rehearsal';
import { byPerson, personStatus } from '../services/roster';

interface ScheduleDetailModalProps {
  event: WorshipEvent;
  allEvents: WorshipEvent[];
  allUsers: User[];
  allSongs: Song[];
  onClose: () => void;
  onSaveEvent: (updatedEvent: WorshipEvent) => void;
  onPublish: (event: WorshipEvent) => void;
  /** Músico na nuvem: consulta a escala e responde só a própria presença. */
  readOnly?: boolean;
  currentUserId?: string;
  onRespond?: (eventMemberId: string, status: 'CONFIRMED' | 'DECLINED', reason?: string) => void;
  /** Na nuvem: substituição da própria pessoa e pedidos deste culto. */
  topSlot?: React.ReactNode;
  /** Na nuvem: link e falta em cada pessoa. */
  memberExtras?: (lines: ScheduleMember[]) => React.ReactNode;
  onUnpublish?: () => void;
  /** Abre o formulário de nova escala preenchido com esta. */
  onDuplicate?: (event: WorshipEvent) => void;
  /** Data de hoje no fuso da igreja: publicar antes dela não é possível. */
  today?: string;
  /** Culto já começado: o músico não responde mais. */
  started?: boolean;
  /** Na nuvem: avisa na sugestão quando o período de restrições ainda está aberto. */
  periods?: AvailabilityPeriod[];
  /** Fuso em que o culto começa. */
  timeZone?: string;
  /** Na nuvem: linhas da escala com pedido de substituição em aberto. */
  openRequests?: Set<string>;
  /** Na nuvem: a função de quem já tinha respondido mudou. */
  onFunctionChanged?: (memberId: string) => void;
  /** Falso na nuvem sem a migração 001600: os campos do ensaio somem. */
  rehearsal?: boolean;
}

export const ScheduleDetailModal: React.FC<ScheduleDetailModalProps> = ({
  event,
  allEvents,
  allUsers,
  allSongs,
  onClose,
  onSaveEvent,
  onPublish,
  readOnly = false,
  currentUserId,
  onRespond,
  topSlot,
  memberExtras,
  onUnpublish,
  onDuplicate,
  today,
  started = false,
  periods,
  timeZone,
  openRequests,
  onFunctionChanged,
  rehearsal = true,
}) => {
  const [activeTab, setActiveTab] = useState<'members' | 'setlist' | 'info'>('members');
  
  // Sem cópia local: a janela sempre mostra a escala atual de quem a abriu.
  const currentEvent = event;
  const past = Boolean(today && currentEvent.date < today);
  const type = useContext(MinistryKind);
  const songsHere = usesSongs(type, currentEvent);
  // A aba some se a finalidade mudar com ela aberta.
  const tab = activeTab === 'setlist' && !songsHere ? 'members' : activeTab;
  // Data passada em escala publicada não é gravada (o banco recusa).
  const [refusedDate, setRefusedDate] = useState<string | null>(null);
  const [declining, setDeclining] = useState<string | null>(null);
  const [reason, setReason] = useState('');

  const [suggesting, setSuggesting] = useState(false);
  // Sugestão só para rascunho que ainda não começou.
  const canSuggest = !readOnly && canSuggestFor(currentEvent, timeZone);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-4xl max-h-[92vh] sm:max-h-[88vh] shadow-2xl overflow-hidden my-auto flex flex-col">
        
        {/* Modal Header */}
        <div className="bg-slate-50/80 px-4 sm:px-6 py-3.5 border-b border-slate-200 flex items-start justify-between flex-shrink-0">
          <div className="space-y-1">
            <div className="flex items-center space-x-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-md border border-indigo-200">
                {readOnly ? 'Escala' : 'Gerenciador de Escala'}
              </span>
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
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
              {currentEvent.title}
            </h2>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
              <span className="flex items-center space-x-1">
                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                <span>{formatDate(currentEvent.date)}</span>
              </span>
              <span className="flex items-center space-x-1">
                <Clock className="w-3.5 h-3.5 text-slate-400" />
                <span>{currentEvent.time} {currentEvent.endTime ? `às ${currentEvent.endTime}` : ''}</span>
              </span>
              <span className="flex items-center space-x-1">
                <MapPin className="w-3.5 h-3.5 text-slate-400" />
                <span>{currentEvent.location}</span>
              </span>
              {rehearsalLabel(currentEvent) && (
                <span className="flex w-full min-w-0 items-start gap-1 font-semibold text-indigo-700">
                  <Repeat className="mt-0.5 w-3.5 h-3.5 shrink-0" />
                  <span className="min-w-0 break-words">Ensaio: {rehearsalLabel(currentEvent)}</span>
                </span>
              )}
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-xl bg-white hover:bg-slate-100 text-slate-400 hover:text-slate-700 border border-slate-200 shadow-xs transition touch-manipulation active:scale-95 ml-3"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Subnav Tabs & Quick Actions */}
        <div className="bg-white px-4 sm:px-6 py-2 border-b border-slate-200 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 flex-shrink-0">
          <div className="flex space-x-1 overflow-x-auto scrollbar-none py-0.5">
            <button
              onClick={() => setActiveTab('members')}
              className={`flex items-center space-x-2 px-3.5 py-1.5 rounded-xl text-xs font-bold transition whitespace-nowrap touch-manipulation ${
                tab === 'members'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <Users className="w-4 h-4" />
              <span>Equipe ({byPerson(currentEvent.members).length})</span>
            </button>

            {songsHere && (
            <button
              onClick={() => setActiveTab('setlist')}
              className={`flex items-center space-x-2 px-3.5 py-1.5 rounded-xl text-xs font-bold transition whitespace-nowrap touch-manipulation ${
                tab === 'setlist'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <Music className="w-4 h-4" />
              <span>Repertório ({currentEvent.setlist.length})</span>
            </button>
            )}

            <button
              onClick={() => setActiveTab('info')}
              className={`flex items-center space-x-2 px-3.5 py-1.5 rounded-xl text-xs font-bold transition whitespace-nowrap touch-manipulation ${
                tab === 'info'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <Info className="w-4 h-4" />
              <span>Informações</span>
            </button>
          </div>

          <div className={readOnly ? 'hidden' : 'flex flex-wrap items-center gap-2 justify-end'}>
            {onUnpublish && currentEvent.status !== 'DRAFT' && (
              <button onClick={onUnpublish} className="text-xs font-semibold text-slate-600 underline">
                Voltar para rascunho
              </button>
            )}
            {onDuplicate && (
              <button
                type="button"
                onClick={() => onDuplicate(currentEvent)}
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                Duplicar
              </button>
            )}
            {past && <span className="text-xs font-semibold text-slate-500">Data passada: não dá para publicar.</span>}
            <button
              hidden={past}
              onClick={() => onPublish(currentEvent)}
              className="flex items-center space-x-1.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3.5 py-1.5 rounded-xl shadow-xs transition touch-manipulation active:scale-95"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{currentEvent.status === 'DRAFT' ? 'Publicar escala' : 'Avisar de novo'}</span>
            </button>
          </div>
        </div>

        {/* Modal Body Content */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-4 flex-1">
          
          {/* TAB 1: MEMBERS / SCALE ROSTER */}
          {tab === 'members' && (
            <div className="space-y-4">

              {topSlot}
              
              {readOnly && byPerson(currentEvent.members.filter((m) => m.userId === currentUserId)).map((lines) => {
                const mine = lines[0];
                const status = personStatus(lines);
                const changed = lines.filter((m) => m.previousInstrument && m.status === 'PENDING');
                return (
                <div key={mine.id} className="rounded-xl border border-indigo-200 bg-indigo-50 p-4 space-y-3 text-xs">
                  <p className="font-bold text-slate-900">
                    Sua escala: {lines.map((m) => m.instrument).join(', ')} ·{' '}
                    {status === 'CONFIRMED' ? 'presença confirmada' : status === 'DECLINED' ? 'você avisou que não pode' : 'aguardando sua resposta'}
                  </p>
                  {changed.length > 0 && (
                    <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-2 font-semibold text-amber-800">
                      Sua função mudou: {changed.map((m) => `${m.previousInstrument} → ${m.instrument}`).join(', ')}. Confirme de novo.
                    </p>
                  )}
                  {started ? (
                    <p className="text-slate-600">
                      {isPresentation(type, currentEvent) ? 'A apresentação' : 'O culto'} já começou: a resposta não pode mais ser alterada. Se precisar, fale com a liderança.
                    </p>
                  ) : declining === mine.id ? (
                    <div className="space-y-2">
                      <textarea
                        rows={2}
                        maxLength={500}
                        aria-label="Justificativa"
                        placeholder="Por que não pode?"
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 bg-white p-2 text-slate-900"
                      />
                      <div className="flex gap-2 justify-end">
                        <button onClick={() => setDeclining(null)} className="px-3 py-2 font-semibold text-slate-600">
                          Cancelar
                        </button>
                        <button
                          disabled={!reason.trim()}
                          onClick={() => {
                            onRespond?.(mine.id, 'DECLINED', reason.trim());
                            setDeclining(null);
                          }}
                          className="rounded-lg bg-rose-600 px-3 py-2 font-bold text-white disabled:opacity-40"
                        >
                          Enviar recusa
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex gap-2">
                      <button
                        onClick={() => onRespond?.(mine.id, 'CONFIRMED')}
                        className="flex-1 rounded-lg bg-emerald-600 px-3 py-2 font-bold text-white"
                      >
                        Confirmar presença
                      </button>
                      <button
                        onClick={() => {
                          setReason('');
                          setDeclining(mine.id);
                        }}
                        className="flex-1 rounded-lg border border-rose-200 bg-white px-3 py-2 font-bold text-rose-700"
                      >
                        Não posso
                      </button>
                    </div>
                  )}
                </div>
                );
              })}

              {canSuggest && (
                <button
                  onClick={() => setSuggesting(true)}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-xs font-bold text-indigo-700"
                >
                  <Sparkles className="h-4 w-4" /> Sugerir equipe
                </button>
              )}

              {!readOnly && (
                <AddMembers
                  event={currentEvent}
                  events={allEvents}
                  users={allUsers}
                  today={today ?? todayIso()}
                  onSave={(members) => onSaveEvent({ ...currentEvent, members })}
                  openRequests={openRequests}
                  timeZone={timeZone}
                  onFunctionChanged={onFunctionChanged}
                />
              )}

              <RosterList
                event={currentEvent}
                events={allEvents}
                users={allUsers}
                readOnly={readOnly}
                currentUserId={currentUserId}
                onChange={(members) => onSaveEvent({ ...currentEvent, members })}
                memberExtras={memberExtras}
                openRequests={openRequests}
                timeZone={timeZone}
                onFunctionChanged={onFunctionChanged}
              />

            </div>
          )}

          {/* TAB 2: SETLIST / REPERTOIRE BUILDER */}
          {tab === 'setlist' && (
            <SetlistEditor
              event={currentEvent}
              allSongs={allSongs}
              readOnly={readOnly}
              onChange={(setlist) => onSaveEvent({ ...currentEvent, setlist })}
            />
          )}

          {/* TAB 3: GENERAL INFO & NOTES */}
          {tab === 'info' && (
            <fieldset disabled={readOnly} className="space-y-4">
              {type === 'dance' && (
                <div className="space-y-2">
                  <PurposeField
                    value={currentEvent.purpose}
                    onChange={(purpose) => {
                      const count = currentEvent.setlist.length;
                      if (
                        purpose === 'service' &&
                        count &&
                        !confirm(
                          `Esta apresentação tem ${count} ${count === 1 ? 'música' : 'músicas'}. Como Culto, ${count === 1 ? 'ela fica guardada' : 'elas ficam guardadas'}, mas não ${count === 1 ? 'aparece' : 'aparecem'} na escala nem no convite. Nada é apagado: volte para Apresentação para ver de novo. Continuar?`,
                        )
                      ) {
                        return;
                      }
                      onSaveEvent({ ...currentEvent, purpose });
                    }}
                  />
                  {!songsHere && currentEvent.setlist.length > 0 && (
                    <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs font-semibold text-amber-800">
                      {currentEvent.setlist.length === 1 ? '1 música guardada' : `${currentEvent.setlist.length} músicas guardadas`}: aparece
                      {currentEvent.setlist.length === 1 ? '' : 'm'} quando a escala voltar a ser Apresentação.
                    </p>
                  )}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Título do Evento</label>
                  <input
                    type="text"
                    value={currentEvent.title}
                    onChange={(e) => {
                      const upd = { ...currentEvent, title: e.target.value };
                      onSaveEvent(upd);
                    }}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{isPresentation(type, currentEvent) ? 'Líder da apresentação' : 'Líder do culto'}</label>
                  <select
                    aria-label={isPresentation(type, currentEvent) ? 'Líder da apresentação' : 'Líder do culto'}
                    value={currentEvent.leaderId}
                    onChange={(e) => {
                      const leader = allUsers.find((u) => u.id === e.target.value);
                      onSaveEvent({ ...currentEvent, leaderId: leader?.id ?? '', leaderName: leader?.name ?? '' });
                    }}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900"
                  >
                    <option value="">Sem líder</option>
                    {allUsers
                      .filter((u) => !u.removedAt || u.id === currentEvent.leaderId)
                      .map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Local</label>
                  <input
                    type="text"
                    value={currentEvent.location}
                    onChange={(e) => {
                      const upd = { ...currentEvent, location: e.target.value };
                      onSaveEvent(upd);
                    }}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Data</label>
                  <input
                    type="date"
                    value={refusedDate ?? currentEvent.date}
                    onChange={(e) => {
                      const date = e.target.value;
                      const refused = Boolean(today && currentEvent.status === 'PUBLISHED' && date && date < today);
                      setRefusedDate(refused ? date : null);
                      if (!refused) onSaveEvent({ ...currentEvent, date });
                    }}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-indigo-500"
                  />
                  {refusedDate && (
                    <p role="alert" className="mt-1 text-[11px] font-semibold text-rose-700">
                      Escala publicada não aceita data passada. A data não foi alterada.
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Horário de Início</label>
                  <input
                    type="time"
                    value={currentEvent.time}
                    onChange={(e) => {
                      const upd = { ...currentEvent, time: e.target.value };
                      onSaveEvent(upd);
                    }}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              {rehearsal && (
                <RehearsalFields
                  value={currentEvent}
                  eventDate={currentEvent.date}
                  onChange={(patch) => onSaveEvent({ ...currentEvent, ...patch })}
                />
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Observações Gerais da Equipe ({type === 'music' ? 'Passagem de som' : 'Chegada'}, vestimenta, avisos)
                </label>
                <textarea
                  rows={4}
                  value={currentEvent.generalNotes || ''}
                  onChange={(e) => {
                    const upd = { ...currentEvent, generalNotes: e.target.value };
                    onSaveEvent(upd);
                  }}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-indigo-500"
                  placeholder={`Ex: ${type === 'music' ? 'Passagem de som' : 'Chegada'} às 17h30. Vestimenta: Preto ou azul escuro...`}
                />
              </div>
            </fieldset>
          )}

        </div>

        {/* Modal Footer */}
        <div className="bg-slate-50/90 px-6 py-3 border-t border-slate-200 flex items-center justify-between flex-shrink-0">
          <span className="text-xs text-slate-500 font-medium">
            {byPerson(currentEvent.members).length} membros escalados
            {songsHere && <> &bull; {currentEvent.setlist.length} músicas no repertório</>}
          </span>

          <button
            onClick={onClose}
            className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-5 py-2 rounded-xl text-xs transition shadow-sm touch-manipulation active:scale-95"
          >
            Concluir & Fechar
          </button>
        </div>

      </div>
      {suggesting && canSuggest && (
        <AutoScheduleModal
          targets={[currentEvent]}
          events={allEvents}
          users={allUsers}
          periods={periods}
          timeZone={timeZone}
          onApply={(updated) => updated.forEach(onSaveEvent)}
          onClose={() => setSuggesting(false)}
        />
      )}
    </div>
  );
};
