import React, { useContext, useEffect, useRef } from 'react';
import { ArrowLeft, LogOut, Mail, MessageCircle, Pencil, Trash2 } from 'lucide-react';
import { User, UserRole, WorshipEvent } from '../types';
import { roleLabels, say } from '../services/ministry';
import { MinistryKind } from './functionOptions';
import { groupDates, confirmationCount } from '../services/roster';
import { initials } from '../services/songMedia';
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

interface MemberProfileProps {
  member: User;
  events: WorshipEvent[];
  today: string;
  onBack: () => void;
  /** Faltas, motivos e registro de datas: só a liderança e a própria pessoa. */
  canSeePrivate: boolean;
  onUpdate: (user: User) => void | Promise<boolean>;
  unavailability?: { withReason?: boolean; isLocked?: (date: string) => boolean };
  onEditFunctions?: () => void;
  onChangeRole?: (role: UserRole) => void;
  onRemove?: () => void;
  onLeave?: () => void;
}

export const MemberProfile: React.FC<MemberProfileProps> = ({
  member,
  events,
  today,
  onBack,
  canSeePrivate,
  onUpdate,
  unavailability,
  onEditFunctions,
  onChangeRole,
  onRemove,
  onLeave,
}) => {
  const kind = useContext(MinistryKind);
  const labels = roleLabels(kind);
  const back = useRef<HTMLButtonElement>(null);
  useEffect(() => back.current?.focus({ preventScroll: true }), []);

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
    ...(canSeePrivate ? [{ label: 'Faltas sem aviso', value: String(noShows) }] : []),
    { label: 'Indisponibilidades futuras', value: String(ranges.length) },
  ];
  const phone = member.phone?.replace(/\D/g, '');

  return (
    <div data-testid="member-profile" className="mx-auto max-w-2xl space-y-3">
      <button ref={back} type="button" onClick={onBack} className="-ml-2 inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-xs font-bold text-indigo-700">
        <ArrowLeft className="h-4 w-4" /> Membros
      </button>

      <div className="flex flex-col items-center gap-1.5 text-center">
        <span aria-hidden className="flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-600 text-xl font-bold text-white">
          {initials(member.name)}
        </span>
        <h2 className="max-w-full break-words text-lg font-extrabold text-slate-900">{member.name}</h2>
        <p className="flex flex-wrap items-center justify-center gap-1.5 text-[11px] text-slate-500">
          <span className={`rounded-md border px-1.5 py-0.5 font-bold ${ROLE_STYLES[member.role]}`}>{labels[member.role]}</span>
          <span>desde {new Date(member.createdAt).toLocaleDateString('pt-BR')}</span>
        </p>
        <p className="max-w-full break-all text-xs text-slate-500">
          {[member.email, member.phone].filter(Boolean).join(' · ') || 'Sem contato cadastrado'}
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          {phone && (
            <a href={`https://wa.me/${phone}`} target="_blank" rel="noreferrer" className={action}>
              <MessageCircle className="h-3.5 w-3.5 text-emerald-600" /> WhatsApp
            </a>
          )}
          {member.email && (
            <a href={`mailto:${member.email}`} className={action}>
              <Mail className="h-3.5 w-3.5 text-indigo-600" /> E-mail
            </a>
          )}
        </div>
      </div>

      <dl className={`grid gap-2 ${stats.length === 4 ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'}`}>
        {stats.map((stat) => (
          <div key={stat.label} data-testid="member-stat" className="flex flex-col-reverse justify-end rounded-xl border border-slate-200 bg-white p-2 text-center">
            <dt className="text-[10px] font-semibold leading-tight text-slate-500">{stat.label}</dt>
            <dd className="text-lg font-extrabold text-slate-900">{stat.value}</dd>
          </div>
        ))}
      </dl>

      <section aria-label="Funções" className={block}>
        <div className="flex items-center justify-between gap-2">
          <h3 className={heading}>Funções</h3>
          {onEditFunctions && (
            <button type="button" aria-haspopup="dialog" onClick={onEditFunctions} className={action}>
              <Pencil className="h-3.5 w-3.5" /> Editar
            </button>
          )}
        </div>
        {member.instruments.length ? (
          <div className="flex flex-wrap gap-1 text-xs">
            {member.instruments.map((inst) => (
              <span key={inst} className="rounded-md bg-indigo-50 px-2 py-0.5 font-bold text-indigo-700">{inst}</span>
            ))}
          </div>
        ) : (
          <p className="text-xs font-semibold text-amber-800">Sem função definida.</p>
        )}
      </section>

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

      {onChangeRole && (
        <section aria-label="Permissões" className={block}>
          <h3 className={heading}>Permissões</h3>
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
        </section>
      )}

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
    </div>
  );
};
