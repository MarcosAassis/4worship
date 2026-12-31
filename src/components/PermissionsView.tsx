import React, { useState } from 'react';
import { ArrowLeft, ListMusic, Music2, ShieldCheck } from 'lucide-react';
import type { User } from '../types';
import type { Permission, Permissions } from '../services/permissions';
import { Avatar } from './Avatar';

const KEYS = [
  {
    id: 'songs' as const,
    icon: Music2,
    title: 'Cadastrar e editar músicas',
    hint: 'Coloca músicas novas no repertório e corrige as que já existem. Não exclui.',
  },
  {
    id: 'setlist' as const,
    icon: ListMusic,
    title: 'Montar o repertório das escalas',
    hint: 'Escolhe as músicas, a ordem, o tom e o vocal nas escalas publicadas, até o culto começar.',
  },
];

/** Quem, além da liderança, pode mexer nas músicas. */
export const PermissionsView: React.FC<{
  team: User[];
  permissions: NonNullable<Permissions>;
  onSave: (member: User, next: Permission) => Promise<unknown>;
  onBack: () => void;
  onInvite: () => void;
}> = ({ team, permissions, onSave, onBack, onInvite }) => {
  const [saving, setSaving] = useState('');
  // Só músico com conta: líder e administrador já podem tudo.
  const people = team.filter((m) => m.role === 'MUSICIAN' && m.hasAccount && !m.removedAt);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <button type="button" onClick={onBack} className="flex min-h-11 items-center gap-2 text-xs font-bold text-indigo-700">
        <ArrowLeft className="h-4 w-4" /> Voltar para a Equipe
      </button>

      <div className="flex gap-3 rounded-2xl border border-indigo-200 bg-indigo-50 p-4">
        <ShieldCheck className="h-6 w-6 shrink-0 text-indigo-700" />
        <div className="min-w-0 space-y-1">
          <h2 className="text-base font-extrabold text-slate-900">Quem pode mexer nas músicas</h2>
          <p className="text-xs text-slate-700">Ligue a chave ao lado do que a pessoa pode fazer. Vale na hora.</p>
          <p className="text-xs text-slate-700">
            Líderes e administradores já podem tudo. O ministro do dia sempre pode escolher as músicas do culto dele.
          </p>
        </div>
      </div>

      {!people.length && (
        <div className="space-y-3 rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center">
          <p className="text-sm text-slate-600">Ninguém para liberar ainda. A pessoa precisa ter conta no app.</p>
          <button type="button" onClick={onInvite} className="min-h-11 rounded-xl bg-indigo-600 px-4 text-xs font-bold text-white">
            Ver a Equipe e convidar
          </button>
        </div>
      )}

      <ul className="grid items-start gap-3 sm:grid-cols-2">
        {people.map((member) => {
          const current = permissions[member.id] ?? { songs: false, setlist: false };
          return (
            <li key={member.id} className="rounded-2xl border border-slate-200 bg-white p-3 shadow-xs">
              <div className="flex items-center gap-3 pb-2">
                <Avatar user={member} className="h-11 w-11 rounded-full bg-indigo-600 text-xs text-white" />
                <h3 className="min-w-0 break-words text-sm font-extrabold text-slate-900">{member.name}</h3>
                {saving === member.id && (
                  <span role="status" className="ml-auto shrink-0 text-[11px] text-slate-500">
                    Salvando…
                  </span>
                )}
              </div>
              {KEYS.map(({ id, icon: Icon, title, hint }) => {
                const on = current[id];
                return (
                  <button
                    key={id}
                    type="button"
                    role="switch"
                    aria-checked={on}
                    aria-label={`${title}: ${member.name}`}
                    disabled={Boolean(saving)}
                    onClick={async () => {
                      setSaving(member.id);
                      await onSave(member, { ...current, [id]: !on });
                      setSaving('');
                    }}
                    className="flex min-h-16 w-full items-center gap-3 border-t border-slate-200 py-2 text-left disabled:opacity-60"
                  >
                    <Icon className="h-5 w-5 shrink-0 text-indigo-600" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs font-bold text-slate-900">{title}</span>
                      <span className="block text-[11px] text-slate-500">{hint}</span>
                    </span>
                    <span className="flex shrink-0 flex-col items-center gap-0.5">
                      <span className={`flex h-7 w-12 items-center rounded-full p-0.5 ${on ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-600'}`}>
                        <span className={`h-6 w-6 rounded-full shadow transition-transform ${on ? 'translate-x-5' : ''} bg-[#fff]`} />
                      </span>
                      <span className="text-[10px] font-bold text-slate-600">{on ? 'Ligado' : 'Desligado'}</span>
                    </span>
                  </button>
                );
              })}
            </li>
          );
        })}
      </ul>
    </div>
  );
};
