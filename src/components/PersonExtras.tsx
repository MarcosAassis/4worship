import React, { useContext, useState } from 'react';
import { Cake, Camera, ChevronRight, ImagePlus, Trash2 } from 'lucide-react';
import { User } from '../types';
import { birthdayLabel, birthdayShort, daysInMonth, MONTHS } from '../services/birthdays';
import { squarePhoto } from '../services/photo';
import { Avatar } from './Avatar';
import { Group, type GroupData } from './group';
import { Sheet } from './Sheet';

const button =
  'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50';
const select = 'min-h-11 w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-800';
const overlay =
  'absolute -bottom-1 -right-1 flex h-11 w-11 items-center justify-center rounded-full border-2 border-white shadow-md disabled:opacity-50 dark:border-slate-900';
const NOT_SAVED = 'Não foi possível salvar. Confira a conexão e tente de novo.';

function useSave() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  /** Verdadeiro quando gravou. */
  const run = async (task: () => Promise<boolean>) => {
    setBusy(true);
    setError('');
    try {
      const ok = await task();
      if (!ok) setError(NOT_SAVED);
      return ok;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : NOT_SAVED);
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run };
}

const Status: React.FC<{ busy: boolean; error: string }> = ({ busy, error }) => (
  <>
    {busy && <p role="status" className="text-[11px] text-slate-500">Salvando…</p>}
    {error && <p role="alert" className="text-[11px] font-semibold text-rose-700">{error}</p>}
  </>
);

/** Foto grande da ficha. Cada um muda a sua; o administrador pode remover a dos outros. */
export const PersonPhoto: React.FC<{ member: User }> = ({ member }) => {
  const group = useContext(Group);
  const [open, setOpen] = useState(false);
  const { busy, error, run } = useSave();
  const own = Boolean(group?.extras) && member.id === group?.me.id;
  const moderate = Boolean(group?.extras && group.isAdmin && member.photoUrl) && !own;

  const remove = async () => {
    if (!confirm('Remover a foto?')) return;
    if (await run(() => group!.savePhoto(member, null))) setOpen(false);
  };

  return (
    <div className="flex flex-col items-center gap-1">
      <div className="relative">
        <Avatar user={member} className="h-32 w-32 rounded-full bg-indigo-600 text-4xl text-white ring-4 ring-indigo-500/20" />
        {own && (
          <button type="button" aria-label="Foto de perfil" aria-haspopup="dialog" onClick={() => setOpen(true)} className={`${overlay} bg-indigo-600 text-white hover:bg-indigo-700`}>
            <Camera className="h-5 w-5" />
          </button>
        )}
        {moderate && (
          <button type="button" aria-label="Remover foto" disabled={busy} onClick={() => void remove()} className={`${overlay} bg-rose-600 text-white hover:bg-rose-700`}>
            <Trash2 className="h-5 w-5" />
          </button>
        )}
      </div>
      {!open && <Status busy={busy} error={error} />}
      {open && group && (
        <Sheet label="Foto de perfil" title="Foto de perfil" onClose={() => setOpen(false)}>
          <div className="safe-area-pb min-h-0 space-y-2 overflow-y-auto p-4">
            <label className={`${button} w-full cursor-pointer focus-within:ring-2 focus-within:ring-indigo-500`}>
              <ImagePlus className="h-4 w-4 text-indigo-600" />
              {member.photoUrl ? 'Trocar foto' : 'Enviar foto'}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                aria-label="Escolher foto"
                disabled={busy}
                className="sr-only"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file && (await run(async () => group.savePhoto(member, await squarePhoto(file))))) setOpen(false);
                }}
              />
            </label>
            {member.photoUrl && (
              <button type="button" disabled={busy} onClick={() => void remove()} className={`${button} w-full`}>
                <Trash2 className="h-4 w-4 text-rose-600" /> Remover foto
              </button>
            )}
            <p className="text-[11px] text-slate-500">Opcional. Vale em todos os seus grupos; cada equipe vê só no próprio.</p>
            <Status busy={busy} error={error} />
          </div>
        </Sheet>
      )}
    </div>
  );
};

/** Aniversário na ficha: só dia e mês. O próprio toca para mudar; o administrador, para remover. */
export const PersonBirthday: React.FC<{ member: User }> = ({ member }) => {
  const group = useContext(Group);
  const [open, setOpen] = useState(false);
  if (!group?.extras) return null;
  const own = member.id === group.me.id;
  const editable = own || (group.isAdmin && Boolean(member.birthday));
  if (!editable && !member.birthday) return null;

  const content = (
    <>
      <Cake aria-hidden className="h-4 w-4 shrink-0 text-amber-600" />
      <span className="sr-only">Aniversário: </span>
      <span>{member.birthday ? birthdayShort(member.birthday) : 'Adicionar aniversário'}</span>
    </>
  );
  return (
    <>
      {editable ? (
        <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 font-semibold text-slate-600 hover:bg-slate-100">
          {content}
          <ChevronRight aria-hidden className="h-3.5 w-3.5 text-slate-400" />
        </button>
      ) : (
        <p className="flex min-h-8 items-center gap-1.5">{content}</p>
      )}
      {open && <BirthdaySheet member={member} own={own} group={group} onClose={() => setOpen(false)} />}
    </>
  );
};

const BirthdaySheet: React.FC<{ member: User; own: boolean; group: GroupData; onClose: () => void }> = ({ member, own, group, onClose }) => {
  const [day, setDay] = useState(member.birthday?.day ?? 0);
  const [month, setMonth] = useState(member.birthday?.month ?? 0);
  const { busy, error, run } = useSave();
  const changed = day !== (member.birthday?.day ?? 0) || month !== (member.birthday?.month ?? 0);
  const save = async (value: { day: number; month: number } | null) => {
    if (await run(() => group.saveBirthday(member, value))) onClose();
  };

  return (
    <Sheet label="Aniversário" title="Aniversário" onClose={onClose}>
      <div className="safe-area-pb min-h-0 space-y-3 overflow-y-auto p-4">
        {own ? (
          <>
            <div className="grid grid-cols-[1fr_2fr] gap-2">
              <select aria-label="Dia" value={day} onChange={(e) => setDay(Number(e.target.value))} className={select}>
                <option value={0}>Dia</option>
                {Array.from({ length: month ? daysInMonth(month) : 31 }, (_, i) => (
                  <option key={i + 1} value={i + 1}>{i + 1}</option>
                ))}
              </select>
              <select
                aria-label="Mês"
                value={month}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  setMonth(next);
                  if (next && day > daysInMonth(next)) setDay(0);
                }}
                className={select}
              >
                <option value={0}>Mês</option>
                {MONTHS.map((name, i) => (
                  <option key={name} value={i + 1}>{name}</option>
                ))}
              </select>
            </div>
            <p className="text-[11px] text-slate-500">Opcional, só dia e mês. Vale em todos os seus grupos; as equipes deles veem.</p>
          </>
        ) : (
          <p className="text-xs text-slate-600">{birthdayLabel(member.birthday!)}</p>
        )}
        <div className="flex flex-wrap gap-2">
          {own && (
            <button type="button" disabled={busy || !changed || !day || !month} onClick={() => void save({ day, month })} className={button}>
              Salvar aniversário
            </button>
          )}
          {member.birthday && (
            <button type="button" disabled={busy} onClick={() => void save(null)} className={button}>
              Remover aniversário
            </button>
          )}
        </div>
        <Status busy={busy} error={error} />
      </div>
    </Sheet>
  );
};
