// Janelas abertas pelo menu lateral: avisos, aniversariantes, metrônomo e indisponibilidades.
// "Meu perfil" não é janela: abre a ficha da própria pessoa.
import React, { useContext, useEffect, useState } from 'react';
import { Cake, CalendarOff, ChevronLeft, ChevronRight, CircleUser, Megaphone, Timer, Trash2 } from 'lucide-react';
import { MinistryType, Notice } from '../types';
import { birthdayLabel, birthdaysIn, MONTHS } from '../services/birthdays';
import { hasRepertoire, say } from '../services/ministry';
import { Avatar } from './Avatar';
import { MinistryKind } from './functionOptions';
import { Group, type GroupData } from './group';
import { Metronome } from './Metronome';
import { Sheet } from './Sheet';
import { UnavailabilityEditor } from './UnavailabilityEditor';

export type ToolId = 'notices' | 'birthdays' | 'metronome' | 'unavailability' | 'profile';

export interface Tool {
  id: ToolId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

/** Metrônomo só nos ministérios de música e dança; o resto depende do banco atualizado. */
export function groupTools(type: MinistryType, extras: boolean): Tool[] {
  return [
    ...(extras ? [{ id: 'notices', label: 'Avisos', icon: Megaphone } as const] : []),
    ...(extras ? [{ id: 'birthdays', label: 'Aniversariantes', icon: Cake } as const] : []),
    ...(hasRepertoire(type) ? [{ id: 'metronome', label: 'Metrônomo', icon: Timer } as const] : []),
    { id: 'unavailability', label: 'Minhas indisponibilidades', icon: CalendarOff },
    { id: 'profile', label: 'Meu perfil', icon: CircleUser },
  ];
}

const body = 'safe-area-pb min-h-0 space-y-3 overflow-y-auto p-4';

const authorOf = (group: GroupData, notice: Notice) =>
  group.team.find((u) => u.id === notice.authorId)?.name.replace(' (Você)', '') ?? 'Ex-integrante';
const dateOf = (notice: Notice) => new Date(notice.createdAt).toLocaleDateString('pt-BR');

// Aviso já aberto sai do Início. Fica só neste aparelho; um aviso mais novo volta a aparecer.
const seenKey = (memberId: string) => `4worship_aviso_lido_${memberId}`;
function seenUntil(memberId: string): string {
  try {
    return localStorage.getItem(seenKey(memberId)) ?? '';
  } catch {
    return '';
  }
}

function Notices({ group }: { group: GroupData }) {
  const kind = useContext(MinistryKind);
  const newest = group.notices[0]?.createdAt;
  const memberId = group.me.id;
  useEffect(() => {
    if (!newest) return;
    try {
      localStorage.setItem(seenKey(memberId), newest);
    } catch {
      // Sem armazenamento, o aviso só continua no Início.
    }
  }, [newest, memberId]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = async (task: () => Promise<boolean>, done?: () => void) => {
    setBusy(true);
    setError('');
    const ok = await task().catch(() => false);
    setBusy(false);
    if (ok) done?.();
    else setError('Não foi possível salvar. Confira a conexão e tente de novo.');
  };

  return (
    <div className={body}>
      {group.canManage && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim() && !busy) void run(() => group.publishNotice(text.trim()), () => setText(''));
          }}
        >
          <label className="block text-xs font-bold text-slate-700">
            Novo aviso
            <textarea
              rows={3}
              maxLength={500}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={say(kind, 'Recado para todo o ministério')}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-normal text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </label>
          <button
            type="submit"
            disabled={!text.trim() || busy}
            className="min-h-11 w-full rounded-lg bg-indigo-600 px-3 text-xs font-bold text-white disabled:opacity-50"
          >
            Publicar aviso
          </button>
        </form>
      )}
      {error && <p role="alert" className="text-[11px] font-semibold text-rose-700">{error}</p>}
      {!group.notices.length && <p className="py-4 text-center text-xs text-slate-500">Nenhum aviso ainda.</p>}
      <ul className="space-y-2">
        {group.notices.map((notice) => (
          <li key={notice.id} data-testid="notice" className="flex gap-2 rounded-xl border border-slate-200 bg-white p-3">
            <div className="min-w-0 flex-1">
              <p className="whitespace-pre-wrap break-words text-sm text-slate-900">{notice.body}</p>
              <p className="mt-1 text-[11px] text-slate-500">{authorOf(group, notice)} · {dateOf(notice)}</p>
            </div>
            {group.canManage && (
              <button
                type="button"
                aria-label="Apagar aviso"
                disabled={busy}
                onClick={() => confirm('Apagar este aviso para todos?') && void run(() => group.deleteNotice(notice.id))}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-slate-500 hover:text-rose-700"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Birthdays({ group }: { group: GroupData }) {
  const currentMonth = Number(group.today.slice(5, 7));
  const [month, setMonth] = useState(currentMonth);
  const list = birthdaysIn(group.team, month);
  const today = Number(group.today.slice(8, 10));
  const arrow = 'flex h-11 w-11 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700';
  return (
    <div className={body}>
      <div className="flex items-center justify-between gap-2">
        <button type="button" aria-label="Mês anterior" onClick={() => setMonth(((month + 10) % 12) + 1)} className={arrow}>
          <ChevronLeft className="h-4 w-4" />
        </button>
        <p aria-live="polite" className="text-sm font-extrabold capitalize text-slate-900">{MONTHS[month - 1]}</p>
        <button type="button" aria-label="Próximo mês" onClick={() => setMonth((month % 12) + 1)} className={arrow}>
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
      {!list.length && <p className="py-4 text-center text-xs text-slate-500">Ninguém informou aniversário neste mês.</p>}
      <ul className="space-y-1.5">
        {list.map((user) => (
          <li key={user.id} data-testid="birthday" className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-2">
            <Avatar user={user} className="h-9 w-9 rounded-full bg-indigo-600 text-xs text-white" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-bold text-slate-900">{user.name.replace(' (Você)', '')}</span>
              <span className="block text-[11px] text-slate-500">{birthdayLabel(user.birthday)}</span>
            </span>
            {month === currentMonth && user.birthday.day === today && (
              <span className="shrink-0 rounded-md border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                Hoje
              </span>
            )}
          </li>
        ))}
      </ul>
      <p className="text-[11px] text-slate-500">Para aparecer aqui, informe o seu em “Meu perfil”.</p>
    </div>
  );
}

export const GroupSheet: React.FC<{ tool: Tool; onClose: () => void }> = ({ tool, onClose }) => {
  const group = useContext(Group)!;
  return (
    <Sheet label={tool.label} title={tool.label} onClose={onClose}>
      {tool.id === 'notices' && <Notices group={group} />}
      {tool.id === 'birthdays' && <Birthdays group={group} />}
      {tool.id === 'metronome' && <Metronome />}
      {tool.id === 'unavailability' && (
        <div className={body}>
          <UnavailabilityEditor user={group.me} onUpdate={group.updateMember} today={group.today} {...group.unavailability} />
        </div>
      )}
    </Sheet>
  );
};

/** O aviso mais recente no Início, por até 30 dias. */
export const LatestNotice: React.FC<{ onOpen: () => void }> = ({ onOpen }) => {
  const group = useContext(Group);
  const notice = group?.extras ? group.notices[0] : undefined;
  if (!group || !notice || Date.now() - Date.parse(notice.createdAt) > 30 * 86_400_000) return null;
  if (notice.createdAt <= seenUntil(group.me.id)) return null;
  return (
    <button
      type="button"
      data-testid="latest-notice"
      onClick={onOpen}
      className="mx-auto mb-4 flex w-full max-w-6xl items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-left"
    >
      <Megaphone className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
      <span className="min-w-0 flex-1">
        <span className="line-clamp-3 whitespace-pre-wrap break-words text-sm font-semibold text-amber-900">{notice.body}</span>
        <span className="mt-1 block text-[11px] text-amber-800">
          {authorOf(group, notice)} · {dateOf(notice)} · Ver avisos
        </span>
      </span>
    </button>
  );
};
