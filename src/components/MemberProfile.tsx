import React, { useContext, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Drama,
  Footprints,
  LogOut,
  Mail,
  MessageCircle,
  Mic,
  MoreVertical,
  Music,
  Pencil,
  SlidersHorizontal,
  Star,
  Trash2,
  Users,
} from 'lucide-react';
import { InstrumentType, MinistryType, User, UserRole, WorshipEvent } from '../types';
import { functionGroups, hasRepertoire, MINISTRY_TYPES, roleLabels, say } from '../services/ministry';
import { MinistryKind } from './functionOptions';
import { groupDates, confirmationCount } from '../services/roster';
import { PersonBirthday, PersonPhoto } from './PersonExtras';
import { Sheet } from './Sheet';
import type { MinistryOption } from './MinistrySwitcher';
import { rangeLabel, UnavailabilityEditor } from './UnavailabilityEditor';

export const ROLE_STYLES: Record<UserRole, string> = {
  ADMIN: 'bg-purple-50 text-purple-700 border-purple-200',
  TEAM_LEADER: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  MUSICIAN: 'bg-slate-100 text-slate-700 border-slate-200',
};

const action =
  'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 transition hover:bg-slate-50';
const block = 'space-y-2 rounded-2xl border border-slate-200 bg-white p-3';
const heading = 'text-xs font-bold text-slate-900';
const contact = 'flex min-h-11 max-w-full items-center gap-1.5 rounded-lg px-2 font-semibold text-slate-600 hover:bg-slate-100';
const menuItem = 'flex min-h-11 w-full items-center gap-2.5 rounded-lg px-3 text-left text-xs font-bold text-slate-700 hover:bg-slate-50';

const FAMILY_ICONS: Record<string, typeof Music> = {
  Vozes: Mic,
  Instrumentos: Music,
  'Técnica e mídia': SlidersHorizontal,
  Técnica: SlidersHorizontal,
  Mídia: SlidersHorizontal,
  Liderança: Star,
  'Elenco e criação': Drama,
  Dança: Footprints,
  Funções: Users,
};

/** Ícone da família da função: a do tipo deste ministério; se não for dele, a de outro tipo. */
function functionIcon(kind: MinistryType, name: InstrumentType) {
  const groups = [kind, ...MINISTRY_TYPES.map((t) => t.id)].flatMap(functionGroups);
  return FAMILY_ICONS[groups.find((g) => g.functions.includes(name))?.title ?? 'Funções'] ?? Users;
}

/** O que o papel permite de fato (as regras do banco: supabase/migrations). */
function roleSummary(kind: MinistryType, role: UserRole) {
  if (role === 'ADMIN') return say(kind, 'Tudo o que a liderança faz, além de mudar papéis e o tipo do ministério.');
  if (role === 'TEAM_LEADER') {
    return `Monta e publica escalas${hasRepertoire(kind) ? ', cuida do repertório' : ''} e gerencia os membros, sem mudar papéis.`;
  }
  return 'Vê as escalas e a equipe, responde aos convites e informa quando não pode.';
}

interface MemberProfileProps {
  member: User;
  events: WorshipEvent[];
  today: string;
  ministryName: string;
  onBack: () => void;
  /** Faltas, motivos e registro de datas: só a liderança e a própria pessoa. */
  canSeePrivate: boolean;
  onUpdate: (user: User) => void | Promise<boolean>;
  unavailability?: { withReason?: boolean; isLocked?: (date: string) => boolean };
  onEditFunctions?: () => void;
  onChangeRole?: (role: UserRole) => void;
  onRemove?: () => void;
  onLeave?: () => void;
  /** Só na própria ficha, na nuvem: integrações e conta. */
  account?: React.ReactNode;
  /** Só na própria ficha, para quem está em mais de um ministério. */
  ministries?: MinistryOption[];
  activeMinistryId?: string;
  onSelectMinistry?: (id: string) => void;
}

export const MemberProfile: React.FC<MemberProfileProps> = ({
  member,
  events,
  today,
  ministryName,
  onBack,
  canSeePrivate,
  onUpdate,
  unavailability,
  onEditFunctions,
  onChangeRole,
  onRemove,
  onLeave,
  account,
  ministries = [],
  activeMinistryId,
  onSelectMinistry,
}) => {
  const kind = useContext(MinistryKind);
  const labels = roleLabels(kind);
  const back = useRef<HTMLButtonElement>(null);
  useEffect(() => back.current?.focus({ preventScroll: true }), []);
  const [menu, setMenu] = useState(false);

  const lines = events.flatMap((event) => event.members.filter((m) => m.userId === member.id).map((line) => ({ event, line })));
  const scales = new Set(lines.map((l) => l.event.id)).size;
  const { asked, confirmed } = confirmationCount(member.id, events);
  const noShows = new Set(lines.filter((l) => l.line.noShowAt && l.line.status !== 'DECLINED').map((l) => l.event.id)).size;
  const ranges = groupDates(
    (member.blockedDates ?? []).filter((d) => d >= today),
    canSeePrivate ? member.blockedReasons : undefined,
  );
  const stats = [
    { label: 'Escalas', value: String(scales) },
    { label: 'Confirmação', value: asked ? `${Math.round((confirmed / asked) * 100)}%` : '—' },
    ...(canSeePrivate ? [{ label: 'Faltas', title: 'Faltas sem aviso', value: String(noShows) }] : []),
    { label: 'Indisp.', title: 'Indisponibilidades futuras', value: String(ranges.length) },
  ];
  const phone = member.phone?.replace(/\D/g, '');
  const fromMenu = (run: () => void) => () => {
    setMenu(false);
    run();
  };

  return (
    <div data-testid="member-profile" className="mx-auto max-w-2xl space-y-3">
      <div className="flex items-center justify-between gap-2">
        <button ref={back} type="button" onClick={onBack} className="-ml-2 inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-xs font-bold text-indigo-700">
          <ArrowLeft className="h-4 w-4" /> Membros
        </button>
        {(onEditFunctions || onRemove || onLeave) && (
          <button type="button" aria-label="Mais opções" aria-haspopup="dialog" onClick={() => setMenu(true)} className="-mr-2 flex h-11 w-11 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100">
            <MoreVertical className="h-5 w-5" />
          </button>
        )}
      </div>

      <div className="flex flex-col items-center text-center">
        <PersonPhoto member={member} />
        <h2 className="mt-3 max-w-full break-words text-xl font-extrabold text-slate-900">{member.name}</h2>
        <div className="flex max-w-full flex-col items-center text-xs text-slate-600">
          {member.email && (
            <a href={`mailto:${member.email}`} className={contact}>
              <Mail aria-hidden className="h-4 w-4 shrink-0 text-indigo-600" />
              <span className="min-w-0 break-all">{member.email}</span>
            </a>
          )}
          {phone && (
            <a href={`https://wa.me/${phone}`} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${member.phone}`} className={contact}>
              <MessageCircle aria-hidden className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>{member.phone}</span>
            </a>
          )}
          {!member.email && !member.phone && <p className="text-slate-500">Sem contato cadastrado</p>}
          <PersonBirthday member={member} />
        </div>
      </div>

      {account}

      {ministries.length > 1 && onSelectMinistry && (
        <div role="group" aria-label={say(kind, 'Seus ministérios')} className="flex flex-wrap justify-center gap-2">
          {ministries.map((ministry) => {
            const active = ministry.id === activeMinistryId;
            return (
              <button
                key={ministry.id}
                type="button"
                aria-pressed={active}
                onClick={() => !active && onSelectMinistry(ministry.id)}
                className={`min-h-11 max-w-full truncate rounded-full border px-4 text-xs font-bold ${
                  active ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {ministry.name}
              </button>
            );
          })}
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white">
        <div className="space-y-3 p-3">
          <div>
            <h3 className="break-words text-sm font-extrabold text-slate-900">{ministryName}</h3>
            <p className="text-[11px] text-slate-500">Na equipe desde {new Date(member.createdAt).toLocaleDateString('pt-BR')}</p>
          </div>
          <dl className={`grid gap-1.5 ${stats.length === 4 ? 'grid-cols-4' : 'grid-cols-3'}`}>
            {stats.map((stat) => (
              <div key={stat.label} data-testid="member-stat" title={stat.title} className="flex min-w-0 flex-col-reverse justify-end rounded-xl bg-slate-50 px-0.5 py-2 text-center">
                <dt className="text-[10px] font-semibold leading-tight text-slate-500">
                  {stat.title ? (
                    <>
                      <span aria-hidden>{stat.label}</span>
                      <span className="sr-only">{stat.title}</span>
                    </>
                  ) : (
                    stat.label
                  )}
                </dt>
                <dd className="text-lg font-extrabold text-slate-900">{stat.value}</dd>
              </div>
            ))}
          </dl>
        </div>

        <section aria-label="Funções" className="space-y-2 border-t border-slate-100 p-3">
          <div className="flex min-h-11 items-center justify-between gap-2">
            <h3 className={heading}>
              Funções <span className="ml-1 rounded-full bg-amber-50 px-2 py-0.5 text-amber-800">{member.instruments.length}</span>
            </h3>
            {onEditFunctions && (
              <button type="button" aria-haspopup="dialog" onClick={onEditFunctions} className={action}>
                <Pencil className="h-3.5 w-3.5" /> Editar
              </button>
            )}
          </div>
          {member.instruments.length ? (
            <ul className="flex flex-wrap gap-1.5 text-xs">
              {member.instruments.map((inst) => {
                const Icon = functionIcon(kind, inst);
                return (
                  <li key={inst} className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 font-bold text-indigo-700">
                    <Icon aria-hidden className="h-3.5 w-3.5" /> {inst}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-xs font-semibold text-amber-800">Sem função definida.</p>
          )}
        </section>

        <section aria-label="Permissões" className="space-y-2 border-t border-slate-100 p-3">
          <h3 className={heading}>Permissões</h3>
          <span className={`inline-block rounded-full border px-3 py-1 text-xs font-bold ${ROLE_STYLES[member.role]}`}>
            {labels[member.role]}
          </span>
          <p className="text-[11px] text-slate-500">
            {member.hasAccount === false ? 'Ainda sem conta: aparece nas escalas, mas não entra no app.' : roleSummary(kind, member.role)}
          </p>
          {onChangeRole && (
            <label className="block text-[11px] font-semibold text-slate-500">
              Papel no app
              <select
                value={member.role}
                onChange={(e) => onChangeRole(e.target.value as UserRole)}
                className="mt-1 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-800"
              >
                {Object.entries(labels).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </label>
          )}
        </section>
      </div>

      <section aria-label="Indisponibilidades" className={block}>
        <h3 className={heading}>Indisponibilidades</h3>
        {canSeePrivate ? (
          <UnavailabilityEditor user={member} onUpdate={onUpdate} today={today} {...unavailability} />
        ) : ranges.length ? (
          <ul className="flex flex-wrap gap-1 text-[11px]">
            {ranges.map((range) => (
              <li key={range.start} className="rounded-md border border-amber-200 bg-amber-50 px-1.5 py-0.5 font-semibold text-amber-900">
                {rangeLabel(range.start, range.end)}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[11px] text-slate-500">Nenhuma data bloqueada daqui para a frente.</p>
        )}
      </section>

      {onRemove && (
        <button type="button" onClick={onRemove} className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 text-xs font-bold text-rose-700">
          <Trash2 className="h-4 w-4" /> Remover da equipe
        </button>
      )}
      {onLeave && (
        <button type="button" onClick={onLeave} className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 text-xs font-bold text-rose-700">
          <LogOut className="h-4 w-4" /> {say(kind, 'Sair deste ministério')}
        </button>
      )}

      {menu && (
        <Sheet label={`Opções de ${member.name}`} title={member.name} onClose={() => setMenu(false)}>
          <div className="safe-area-pb min-h-0 overflow-y-auto p-2">
            {onEditFunctions && (
              <button type="button" onClick={fromMenu(onEditFunctions)} className={menuItem}>
                <Pencil className="h-4 w-4 text-indigo-600" /> Editar funções
              </button>
            )}
            {onRemove && (
              <button type="button" onClick={fromMenu(onRemove)} className={menuItem}>
                <Trash2 className="h-4 w-4 text-rose-600" /> Remover da equipe
              </button>
            )}
            {onLeave && (
              <button type="button" onClick={fromMenu(onLeave)} className={menuItem}>
                <LogOut className="h-4 w-4 text-rose-600" /> {say(kind, 'Sair deste ministério')}
              </button>
            )}
          </div>
        </Sheet>
      )}
    </div>
  );
};
