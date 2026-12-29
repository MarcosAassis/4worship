import React, { useContext, useState } from 'react';
import { Camera, Trash2 } from 'lucide-react';
import { User } from '../types';
import { birthdayLabel, daysInMonth, MONTHS } from '../services/birthdays';
import { squarePhoto } from '../services/photo';
import { Group, type GroupData } from './group';

const button =
  'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50';
const select = 'min-h-11 w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-800';
const NOT_SAVED = 'Não foi possível salvar. Confira a conexão e tente de novo.';

/** Foto e aniversário na ficha. Cada um muda o seu; o administrador pode remover. */
export const PersonExtras: React.FC<{ member: User }> = ({ member }) => {
  const group = useContext(Group);
  if (!group?.extras) return null;
  const own = member.id === group.me.id;
  if (!own && !member.birthday && !(group.isAdmin && member.photoUrl)) return null;
  return <Fields key={member.id} member={member} own={own} group={group} />;
};

const Fields: React.FC<{ member: User; own: boolean; group: GroupData }> = ({ member, own, group }) => {
  const [day, setDay] = useState(member.birthday?.day ?? 0);
  const [month, setMonth] = useState(member.birthday?.month ?? 0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const canRemove = own || group.isAdmin;
  const changed = day !== (member.birthday?.day ?? 0) || month !== (member.birthday?.month ?? 0);

  const run = async (task: () => Promise<boolean>) => {
    setBusy(true);
    setError('');
    try {
      if (!(await task())) setError(NOT_SAVED);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : NOT_SAVED);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-label="Foto e aniversário" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3 text-left">
      {(own || (group.isAdmin && member.photoUrl)) && (
        <div className="space-y-1.5">
          <h3 className="text-xs font-bold text-slate-900">Foto de perfil</h3>
          <div className="flex flex-wrap gap-2">
            {own && (
              <label className={`${button} cursor-pointer focus-within:ring-2 focus-within:ring-indigo-500`}>
                <Camera className="h-4 w-4 text-indigo-600" />
                {member.photoUrl ? 'Trocar foto' : 'Enviar foto'}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  aria-label="Escolher foto"
                  disabled={busy}
                  className="sr-only"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) void run(async () => group.savePhoto(member, await squarePhoto(file)));
                  }}
                />
              </label>
            )}
            {canRemove && member.photoUrl && (
              <button
                type="button"
                disabled={busy}
                onClick={() => confirm('Remover a foto?') && void run(() => group.savePhoto(member, null))}
                className={button}
              >
                <Trash2 className="h-4 w-4 text-rose-600" /> Remover foto
              </button>
            )}
          </div>
          {own && <p className="text-[11px] text-slate-500">Opcional. Só a sua equipe vê.</p>}
        </div>
      )}

      {(own || member.birthday) && (
        <div className="space-y-1.5">
          <h3 className="text-xs font-bold text-slate-900">Aniversário</h3>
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
              <p className="text-[11px] text-slate-500">Opcional, só dia e mês. A equipe vê.</p>
            </>
          ) : (
            <p className="text-xs text-slate-600">{birthdayLabel(member.birthday!)}</p>
          )}
          <div className="flex flex-wrap gap-2">
            {own && (
              <button
                type="button"
                disabled={busy || !changed || !day || !month}
                onClick={() => void run(() => group.saveBirthday(member, { day, month }))}
                className={button}
              >
                Salvar aniversário
              </button>
            )}
            {canRemove && member.birthday && (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    const ok = await group.saveBirthday(member, null);
                    if (ok) {
                      setDay(0);
                      setMonth(0);
                    }
                    return ok;
                  })
                }
                className={button}
              >
                Remover aniversário
              </button>
            )}
          </div>
        </div>
      )}
      {busy && <p role="status" className="text-[11px] text-slate-500">Salvando…</p>}
      {error && <p role="alert" className="text-[11px] font-semibold text-rose-700">{error}</p>}
    </section>
  );
};
