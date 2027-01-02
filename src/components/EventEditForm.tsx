import React, { useContext, useState } from 'react';
import { User, WorshipEvent } from '../types';
import { usesSongs } from '../services/ministry';
import { MinistryKind } from './functionOptions';
import { PurposeField } from './PurposeField';
import { RehearsalFields } from './RehearsalFields';

/** Dados da escala. Cada mudança é gravada na hora. */
export const EventEditForm: React.FC<{
  event: WorshipEvent;
  users: User[];
  today?: string;
  /** Falso na nuvem sem a migração 001600: os campos do ensaio somem. */
  rehearsal: boolean;
  onSave: (event: WorshipEvent) => void;
}> = ({ event, users, today, rehearsal, onSave }) => {
  const type = useContext(MinistryKind);
  const songsHere = usesSongs(type, event);
  // Data passada em escala publicada não é gravada (o banco recusa).
  const [refusedDate, setRefusedDate] = useState<string | null>(null);

  return (
    <div className="space-y-4">
      {type === 'dance' && (
        <div className="space-y-2">
          <PurposeField
            value={event.purpose}
            onChange={(purpose) => {
              const count = event.setlist.length;
              if (
                purpose === 'service' &&
                count &&
                !confirm(
                  `Esta apresentação tem ${count} ${count === 1 ? 'música' : 'músicas'}. Como Culto, ${count === 1 ? 'ela fica guardada' : 'elas ficam guardadas'}, mas não ${count === 1 ? 'aparece' : 'aparecem'} na escala nem no convite. Nada é apagado: volte para Apresentação para ver de novo. Continuar?`,
                )
              ) {
                return;
              }
              onSave({ ...event, purpose });
            }}
          />
          {!songsHere && event.setlist.length > 0 && (
            <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs font-semibold text-amber-800">
              {event.setlist.length === 1 ? '1 música guardada' : `${event.setlist.length} músicas guardadas`}: aparece
              {event.setlist.length === 1 ? '' : 'm'} quando a escala voltar a ser Apresentação.
            </p>
          )}
        </div>
      )}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Título do Evento</label>
          <input
            type="text"
            value={event.title}
            onChange={(e) => {
              const upd = { ...event, title: e.target.value };
              onSave(upd);
            }}
            className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-indigo-500"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Ministro do dia</label>
          <select
            aria-label="Ministro do dia"
            value={event.leaderId}
            onChange={(e) => {
              const leader = users.find((u) => u.id === e.target.value);
              onSave({ ...event, leaderId: leader?.id ?? '', leaderName: leader?.name ?? '' });
            }}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900"
          >
            <option value="">Sem ministro</option>
            {users
              .filter((u) => !u.removedAt || u.id === event.leaderId)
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
            value={event.location}
            onChange={(e) => {
              const upd = { ...event, location: e.target.value };
              onSave(upd);
            }}
            className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-indigo-500"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Data</label>
          <input
            type="date"
            value={refusedDate ?? event.date}
            onChange={(e) => {
              const date = e.target.value;
              const refused = Boolean(today && event.status === 'PUBLISHED' && date && date < today);
              setRefusedDate(refused ? date : null);
              if (!refused) onSave({ ...event, date });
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
            value={event.time}
            onChange={(e) => {
              const upd = { ...event, time: e.target.value };
              onSave(upd);
            }}
            className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-indigo-500"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Horário de Término</label>
          <input
            type="time"
            value={event.endTime ?? ''}
            onChange={(e) => onSave({ ...event, endTime: e.target.value || undefined })}
            className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-indigo-500"
          />
        </div>
      </div>

      {rehearsal && (
        <RehearsalFields
          value={event}
          eventDate={event.date}
          onChange={(patch) => onSave({ ...event, ...patch })}
        />
      )}

      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1">
          Observações Gerais da Equipe ({type === 'music' ? 'Passagem de som' : 'Chegada'}, vestimenta, avisos)
        </label>
        <textarea
          rows={4}
          value={event.generalNotes || ''}
          onChange={(e) => {
            const upd = { ...event, generalNotes: e.target.value };
            onSave(upd);
          }}
          className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-indigo-500"
          placeholder={`Ex: ${type === 'music' ? 'Passagem de som' : 'Chegada'} às 17h30. Vestimenta: Preto ou azul escuro...`}
        />
      </div>
    </div>
  );
};
