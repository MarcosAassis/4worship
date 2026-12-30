// Igreja: uma camada opcional acima dos ministérios (migração 002200).
import React, { useEffect, useState } from 'react';
import { Check, Copy, RefreshCw, UserPlus } from 'lucide-react';
import { Sheet } from '../components/Sheet';
import { say } from '../services/ministry';
import type { MinistryType } from '../types';
import { churchSubscriptionNotice, loadBilling } from './billing';
import * as api from './db';
import { errorMessage } from './supabase';

const field =
  'mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20';
const primary = 'min-h-11 rounded-xl bg-indigo-600 px-4 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50';
const secondary =
  'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50';
const danger = 'min-h-11 rounded-xl border border-rose-200 px-4 text-xs font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-50';

const link = 'block min-h-11 text-left text-xs font-bold text-indigo-700 underline';

const ROLES: Record<api.ChurchRole, string> = { ADMIN: 'Administrador', MEMBER: 'Membro', VIEWER: 'Visualizador' };
/** "seats": o banco já tem as vagas e os pedidos (migração 002300). */
const roleHints = (seats: boolean): Record<api.ChurchRole, string> => ({
  ADMIN: seats
    ? 'aprova ministérios, distribui vagas e muda responsáveis e código.'
    : 'muda responsáveis, ministérios e código.',
  MEMBER: seats ? 'distribui as vagas, vê tudo e copia o código.' : 'vê tudo e copia o código, sem mudar nada disso.',
  VIEWER: seats
    ? 'só acompanha ministérios, vagas e responsáveis, sem o código.'
    : 'só acompanha ministérios, quantidades e responsáveis, sem o código.',
});
const PLAN_NAMES = { free: 'Grátis', up_to_25: 'Até 25', unlimited: 'Ilimitado' };
const seatsText = (count: number) => `${count} ${count === 1 ? 'vaga' : 'vagas'}`;

const people = (count: number) => `${count} ${count === 1 ? 'pessoa' : 'pessoas'}`;
/** "Igreja X", sem repetir a palavra quando o nome já começa com ela. */
export const titled = (name: string) => (/^igreja\b/i.test(name) ? name : `Igreja ${name}`);

const CodeBox: React.FC<{ label: string; code: string; hint: string; children?: React.ReactNode }> = ({
  label,
  code,
  hint,
  children,
}) => {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setFailed(false);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setFailed(true);
    }
  };
  return (
    <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
      <p className="text-xs font-bold text-slate-700">{label}</p>
      <p className="select-all break-all font-mono text-lg font-black tracking-widest text-indigo-800">{code}</p>
      <p className="text-xs text-slate-500">{hint}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => void copy()} className={secondary}>
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? 'Código copiado' : 'Copiar código'}
        </button>
        {children}
      </div>
      <Failure message={failed ? 'Não foi possível copiar. Selecione o código e copie.' : null} />
    </div>
  );
};

/** Uma ação por vez, com o erro mostrado junto dos botões. */
function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (task: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await task();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, setError, run };
}

const Failure: React.FC<{ message: string | null }> = ({ message }) =>
  message ? <p role="alert" className="text-xs font-semibold text-rose-700">{message}</p> : null;

interface ChurchSectionProps {
  organizationId: string;
  type: MinistryType;
  /** Administrador do ministério: cria, entra e sai. */
  isAdmin: boolean;
  /** Igrejas pelas quais a conta responde. */
  churches: api.Church[];
  onChanged: () => void;
  onOpenMyChurch: () => void;
  onOpenInvite: () => void;
  showToast: (message: string) => void;
}

/** Seção das Configurações: a igreja deste ministério. */
export const ChurchSection: React.FC<ChurchSectionProps> = ({
  organizationId,
  type,
  isAdmin,
  churches,
  onChanged,
  onOpenMyChurch,
  onOpenInvite,
  showToast,
}) => {
  /** undefined: ainda não se sabe. */
  const [church, setChurch] = useState<{ name: string } | null | undefined>(undefined);
  const [mode, setMode] = useState<'create' | 'join' | null>(null);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  /** Nome da igreja do código digitado, para confirmar antes de entrar. */
  const [found, setFound] = useState<string | null>(null);
  /** Pedido esperando a igreja. undefined: o banco ainda não tem pedidos (entra direto). */
  const [request, setRequest] = useState<{ name: string } | null | undefined>(undefined);
  /** Assinatura própria que continua cobrando depois de entrar. */
  const [stillCharged, setStillCharged] = useState<string | null>(null);
  const { busy, error, setError, run } = useAction();

  // Também quando a ligação é desfeita em "Minha igreja", por cima desta tela.
  const linked = churches.some((c) => c.organizations.some((o) => o.id === organizationId));
  const load = async () => {
    const next = await api.organizationChurch(organizationId);
    // Sem resposta sobre o pedido, o resto da seção continua aparecendo.
    setRequest(isAdmin ? await api.organizationChurchRequest(organizationId).catch(() => undefined) : undefined);
    setStillCharged(isAdmin && !next ? churchSubscriptionNotice(await loadBilling(organizationId)) : null);
    setChurch(next);
    return next;
  };
  useEffect(() => {
    void load().catch(() => setChurch(undefined));
  }, [organizationId, linked, isAdmin]);

  const close = () => {
    setMode(null);
    setName('');
    setCode('');
    setFound(null);
    setError(null);
  };

  const done = async (message: string) => {
    close();
    showToast(message);
    onChanged();
    await load();
  };

  const responsible = churches.length > 0;
  // Quem administra a igreja do código digitado entra direto, sem pedido.
  const typedCode = code.replace(/[^A-Z0-9]/g, '');
  const needsApproval = request !== undefined && !churches.some((c) => c.role === 'ADMIN' && c.code === typedCode);
  if (church === undefined) return null;

  return (
    <section className="space-y-3 border-t border-slate-200 pt-5">
      <p className="text-sm font-bold text-slate-900">Igreja</p>

      {church && isAdmin && (
        <>
          <p className="break-words text-xs text-slate-500">
            {say(type, 'Este ministério faz parte de')} <strong className="text-slate-900">{church.name}</strong>.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (!confirm(`Sair da ${titled(church.name)}? ${say(type, 'O ministério volta a ser independente.')} Nada é apagado.`)) return;
              void run(async () => {
                await api.leaveChurch(organizationId);
                await done(say(type, 'O ministério saiu da igreja.'));
              });
            }}
            className={danger}
          >
            Sair da igreja
          </button>
        </>
      )}

      {!church && isAdmin && request && (
        <>
          <p role="status" className="break-words rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
            Pedido enviado para a {titled(request.name)}. Falta a igreja aprovar.
          </p>
          {stillCharged && <p className="text-xs font-semibold text-amber-700">{stillCharged}</p>}
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (!confirm(`Cancelar o pedido para entrar na ${titled(request.name)}?`)) return;
              void run(async () => {
                await api.cancelChurchRequest(organizationId);
                await done('Pedido cancelado.');
              });
            }}
            className={secondary}
          >
            Cancelar pedido
          </button>
        </>
      )}

      {!church && isAdmin && !mode && !request && (
        <>
          <p className="text-xs text-slate-500">
            Opcional. A igreja reúne ministérios; quem responde por ela não ganha acesso às escalas nem aos dados deles.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setMode('create')} className={secondary}>
              Criar igreja
            </button>
            <button type="button" onClick={() => setMode('join')} className={secondary}>
              Entrar em uma igreja
            </button>
          </div>
        </>
      )}

      {!church && isAdmin && !request && mode === 'create' && (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return setError('Informe o nome da igreja.');
            void run(async () => {
              await api.createChurch(name.trim(), organizationId);
              await done('Igreja criada.');
            });
          }}
        >
          <label className="block text-xs font-bold text-slate-700">
            Nome da igreja
            <input autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={120} className={field} />
          </label>
          <p className="text-xs text-slate-500">
            {say(type, 'Você fica responsável por ela, e este ministério passa a fazer parte.')}
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy} className={primary}>
              {busy ? 'Aguarde…' : 'Criar igreja'}
            </button>
            <button type="button" disabled={busy} onClick={close} className={secondary}>
              Cancelar
            </button>
          </div>
        </form>
      )}

      {!church && isAdmin && !request && mode === 'join' && (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            const typed = code.trim();
            if (!typed) return setError('Digite o código da igreja.');
            void run(async () => {
              if (!found) {
                const match = await api.previewChurch(typed);
                if (!match) throw { message: 'invalid_code' };
                setFound(match);
                return;
              }
              if (!(await api.joinChurch(organizationId, typed))) throw { message: 'invalid_code' };
              // Quem administra a igreja entra direto; os demais ficam esperando a aprovação.
              const joined = await api.organizationChurch(organizationId);
              await done(say(type, joined ? 'O ministério entrou na igreja.' : 'Pedido enviado. Falta a igreja aprovar.'));
            });
          }}
        >
          <label className="block text-xs font-bold text-slate-700">
            Código da igreja
            <input
              autoFocus
              value={code}
              onChange={(e) => {
                setCode(e.target.value.toUpperCase());
                setFound(null);
                setError(null);
              }}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              className={`${field} font-mono tracking-widest`}
            />
          </label>
          {found ? (
            <p role="status" className="break-words rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
              {say(type, `A ${titled(found)} passa a ser responsável pelo plano deste ministério.`)}
              {needsApproval && ' A igreja precisa aprovar o pedido.'}
              {stillCharged && <span className="mt-1 block">{stillCharged}</span>}
            </p>
          ) : (
            <p className="text-xs text-slate-500">
              {churches.some((c) => c.code) ? 'O código está em “Minha igreja”.' : 'Peça o código a quem responde pela igreja.'}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy} className={primary}>
              {busy ? 'Aguarde…' : !found ? 'Continuar' : needsApproval ? 'Pedir para entrar' : 'Entrar na igreja'}
            </button>
            <button type="button" disabled={busy} onClick={close} className={secondary}>
              Cancelar
            </button>
          </div>
        </form>
      )}

      <Failure message={error} />

      {responsible && (
        <button type="button" onClick={onOpenMyChurch} className={secondary}>
          Minha igreja
        </button>
      )}
      <button type="button" onClick={onOpenInvite} className={link}>
        Tenho um convite de responsável por igreja
      </button>
    </section>
  );
};

const CODE_STAYS = 'O código atual da igreja continua valendo: depois, você pode gerar um novo.';

/** Depois de tirar o acesso de alguém que pode ter visto o código. */
const CodeSuggestion: React.FC<{ onNewCode: () => void }> = ({ onNewCode }) => (
  <div role="status" className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2">
    <p className="text-xs font-semibold text-amber-800">
      O código antigo da igreja continua valendo para quem já o viu.
    </p>
    <button type="button" onClick={onNewCode} className={secondary}>
      <RefreshCw className="h-3.5 w-3.5" /> Gerar novo código
    </button>
  </div>
);

const RoleSelect: React.FC<{
  value: api.ChurchRole;
  onChange: (role: api.ChurchRole) => void;
  disabled?: boolean;
  label: string;
  className: string;
}> = ({ value, onChange, disabled, label, className }) => (
  <select
    aria-label={label}
    value={value}
    disabled={disabled}
    onChange={(e) => onChange(e.target.value as api.ChurchRole)}
    className={className}
  >
    {(Object.keys(ROLES) as api.ChurchRole[]).map((role) => (
      <option key={role} value={role}>{ROLES[role]}</option>
    ))}
  </select>
);

/** Quem responde pela igreja. Só o administrador convida, muda papel e remove. */
const ChurchAdminsList: React.FC<{ church: api.Church; onChanged: () => void; onNewCode: () => void }> = ({
  church,
  onChanged,
  onNewCode,
}) => {
  /** Alguém perdeu acesso e pode ter visto o código. */
  const [suggestCode, setSuggestCode] = useState(false);
  useEffect(() => setSuggestCode(false), [church.code]);
  const [revoked, setRevoked] = useState(false);
  const [admins, setAdmins] = useState<api.ChurchAdmin[] | null>(null);
  const [role, setRole] = useState<api.ChurchRole>('VIEWER');
  const [invite, setInvite] = useState<{ code: string; role: api.ChurchRole } | null>(null);
  const { busy, error, setError, run } = useAction();
  const manage = church.role === 'ADMIN';

  const load = () => api.churchAdminList(church.id).then((list) => setAdmins(list.admins));
  useEffect(() => {
    void load().catch((failure) => setError(errorMessage(failure)));
  }, [church.id, church.role]);

  const lastAdmin = admins?.filter((a) => a.role === 'ADMIN').length === 1;

  return (
    <div className="space-y-2">
      <p className="text-xs font-bold text-slate-700">Responsáveis</p>
      <ul className="space-y-1 text-xs text-slate-500">
        {(Object.keys(ROLES) as api.ChurchRole[]).map((key) => (
          <li key={key}>
            <strong className="text-slate-700">{ROLES[key]}:</strong> {roleHints(church.capacity !== undefined)[key]}
          </li>
        ))}
      </ul>
      {!admins && !error && <p className="text-xs text-slate-500">Carregando…</p>}
      <ul className="space-y-2">
        {admins?.map((admin) => {
          /** O último administrador não sai nem muda de papel. */
          const locked = admin.role === 'ADMIN' && lastAdmin;
          return (
            <li key={admin.user_id} className="space-y-2 rounded-xl border border-slate-200 px-3 py-2">
              <p className="break-words text-sm font-bold text-slate-900">
                {admin.name}
                {admin.is_me && <span className="font-normal text-slate-500"> (você)</span>}
              </p>
              <div className="flex flex-wrap items-center justify-between gap-2">
                {manage && !locked ? (
                  <RoleSelect
                    label={`Papel de ${admin.name}`}
                    value={admin.role}
                    disabled={busy}
                    className="min-h-11 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700"
                    onChange={(next) => {
                      const question =
                        next === 'ADMIN'
                          ? `Tornar ${admin.name} administrador? Essa pessoa poderá mudar responsáveis, inclusive você.`
                          : admin.is_me
                            ? `Mudar o seu papel para ${ROLES[next]}? Você deixa de poder mudar responsáveis, ministérios e código.`
                            : `Mudar o papel de ${admin.name} para ${ROLES[next]}?`;
                      if (!confirm(next === 'VIEWER' ? `${question}\n\n${CODE_STAYS}` : question)) return;
                      void run(async () => {
                        await api.setChurchAdminRole(church.id, admin.user_id, next);
                        if (!admin.is_me && next === 'VIEWER') setSuggestCode(true);
                        onChanged();
                        await load();
                      });
                    }}
                  />
                ) : (
                  <span className="text-xs text-slate-500">{ROLES[admin.role]}</span>
                )}
                {(admin.is_me || manage) && !locked && (
                  <button
                    type="button"
                    disabled={busy}
                    aria-label={admin.is_me ? undefined : `Remover ${admin.name}`}
                    onClick={() => {
                      const question = admin.is_me
                        ? `Deixar de responder pela ${titled(church.name)}?`
                        : `Remover ${admin.name} dos responsáveis?\n\n${CODE_STAYS}`;
                      if (!confirm(question)) return;
                      void run(async () => {
                        await api.removeChurchAdmin(church.id, admin.user_id);
                        onChanged();
                        // Quem saiu não pode mais consultar a lista.
                        if (!admin.is_me) {
                          setSuggestCode(true);
                          await load();
                        }
                      });
                    }}
                    className={danger}
                  >
                    {admin.is_me ? 'Sair desta igreja' : 'Remover'}
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {manage && suggestCode && <CodeSuggestion onNewCode={onNewCode} />}
      {manage && lastAdmin && (
        <p className="text-xs text-slate-500">
          Para sair ou mudar de papel, outra pessoa precisa ser administrador antes.
        </p>
      )}
      {manage &&
        (invite ? (
          <>
            <CodeBox
              label={`Convite para ${ROLES[invite.role]}`}
              code={invite.code}
              hint="Vale uma vez, por 7 dias. Envie só para a pessoa convidada."
            />
            <button type="button" onClick={() => setInvite(null)} className={link}>
              Fazer outro convite
            </button>
          </>
        ) : (
          <div className="space-y-2">
            <p className="text-xs text-slate-500">
              Pode convidar qualquer pessoa, como a secretaria, mesmo sem participar de um ministério.
            </p>
            <label className="block text-xs font-bold text-slate-700">
              Convidar como
              <RoleSelect label="Convidar como" value={role} onChange={setRole} className={field} />
            </label>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setRevoked(false);
                void run(async () => setInvite({ code: await api.createChurchAdminInvite(church.id, role), role }));
              }}
              className={secondary}
            >
              <UserPlus className="h-3.5 w-3.5" /> Convidar
            </button>
          </div>
        ))}
      {manage && (
        <>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (!confirm('Cancelar os convites de responsável que ainda não foram usados? Os códigos enviados deixam de funcionar.')) return;
              setRevoked(false);
              void run(async () => {
                await api.revokeChurchAdminInvites(church.id);
                setInvite(null);
                setRevoked(true);
              });
            }}
            className={danger}
          >
            Cancelar convites pendentes
          </button>
          {revoked && <p role="status" className="text-xs font-semibold text-emerald-700">Convites pendentes cancelados.</p>}
        </>
      )}
      <Failure message={error} />
    </div>
  );
};

const Capacity: React.FC<{ church: api.Church }> = ({ church }) => {
  if (church.capacity === undefined) return null;
  const used = church.used ?? church.total_people;
  return (
    <div className="space-y-1 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
      <p className="text-sm font-bold text-slate-900">
        {church.exempt ? 'Igreja isenta' : church.plan && `Plano ${PLAN_NAMES[church.plan]}`}
      </p>
      {church.capacity === null ? (
        <p>{seatsText(used)} em uso, sem limite.</p>
      ) : (
        <>
          <p className="font-bold text-slate-900">
            {used} de {seatsText(church.capacity)} em uso
          </p>
          <p>
            {seatsText(church.available ?? 0)} {church.available === 1 ? 'livre' : 'livres'} para dividir
            {church.reserved ? `. Vagas fixas nos ministérios: ${church.reserved}.` : '.'}
          </p>
          {used > church.capacity && (
            <p className="font-bold text-amber-700">Acima da capacidade: ninguém sai, mas não entra gente nova.</p>
          )}
        </>
      )}
      {church.enforced === false && <p>Os limites ainda não estão valendo.</p>}
      <p>Na igreja, quem tem conta usa uma vaga só, contada no ministério em que entrou primeiro.</p>
    </div>
  );
};

/** Ministérios pedindo para entrar. Só o administrador da igreja responde. */
const Requests: React.FC<{ church: api.Church; onChanged: () => void }> = ({ church, onChanged }) => {
  const [requests, setRequests] = useState<api.ChurchRequest[]>([]);
  const { busy, error, setError, run } = useAction();

  const load = () => api.churchRequests(church.id).then((list) => setRequests(list ?? []));
  useEffect(() => {
    void load().catch((failure) => setError(errorMessage(failure)));
  }, [church.id]);

  const answer = (request: api.ChurchRequest, approve: boolean) => {
    const question = approve
      ? `Aprovar ${request.name}? A igreja passa a ser responsável pelo plano desse ministério.`
      : `Recusar o pedido de ${request.name}?`;
    if (!confirm(question)) return;
    void run(async () => {
      try {
        await api.answerChurchRequest(church.id, request.organization_id, approve);
        onChanged();
      } finally {
        // O pedido pode ter sido cancelado ou respondido por outra pessoa.
        await load();
      }
    });
  };

  if (!requests.length && !error) return null;
  return (
    <div className="space-y-2">
      <p className="text-xs font-bold text-slate-700">Pedidos para entrar</p>
      <ul className="space-y-2">
        {requests.map((request) => (
          <li key={request.organization_id} className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2">
            <p className="break-words text-sm font-bold text-slate-900">{request.name}</p>
            <p className="break-words text-[11px] text-slate-600">
              {people(request.people)}
              {request.new_seats !== undefined && ` (usa ${seatsText(request.new_seats)} a mais)`} · pedido por {request.requested_by} em{' '}
              {new Date(request.created_at).toLocaleDateString('pt-BR')}
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy} onClick={() => answer(request, true)} className={primary}>
                Aprovar
              </button>
              <button type="button" disabled={busy} onClick={() => answer(request, false)} className={danger}>
                Recusar
              </button>
            </div>
          </li>
        ))}
      </ul>
      <Failure message={error} />
    </div>
  );
};

type Ministry = api.Church['organizations'][number];

/** Um ministério da igreja: pessoas, vagas e, para quem pode, o número fixo e o desligamento. */
const MinistryRow: React.FC<{
  church: api.Church;
  ministry: Ministry;
  onChanged: () => void;
  onUnlinked: () => void;
}> = ({ church, ministry, onChanged, onUnlinked }) => {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');
  const { busy, error, setError, run } = useAction();
  const seats = church.capacity !== undefined;
  const distributes = seats && church.role !== 'VIEWER';
  const fixed = ministry.seats ?? null;

  const save = (next: number | null) =>
    void run(async () => {
      await api.setMinistrySeats(ministry.id, next);
      setEditing(false);
      onChanged();
    });

  return (
    <li className="space-y-2 rounded-xl border border-slate-200 px-3 py-2">
      <div>
        <p className="break-words text-sm font-bold text-slate-900">{ministry.name}</p>
        <p className="text-[11px] text-slate-500">
          {people(ministry.people)}
          {ministry.used !== undefined && ` · ${seatsText(ministry.used)} em uso`}
        </p>
        {ministry.used !== undefined && ministry.people > ministry.used && (
          <p className="text-[11px] text-slate-500">
            {ministry.people - ministry.used === 1 ? '1 pessoa usa' : `${ministry.people - ministry.used} pessoas usam`} vaga de
            outro ministério.
          </p>
        )}
        {seats && (
          <p className="text-[11px] text-slate-500">
            {fixed === null ? 'Divide as vagas livres' : `Vagas fixas: ${fixed}`}
          </p>
        )}
      </div>

      {editing ? (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!/^\d{1,6}$/.test(value.trim())) return setError('Informe um número de vagas, de zero para cima.');
            save(Number(value));
          }}
        >
          <label className="block text-xs font-bold text-slate-700">
            Vagas fixas para {ministry.name}
            <input autoFocus type="number" inputMode="numeric" min={0} value={value} onChange={(e) => setValue(e.target.value)} className={field} />
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy} className={primary}>
              Salvar
            </button>
            {fixed !== null && (
              <button type="button" disabled={busy} onClick={() => save(null)} className={secondary}>
                Tirar o número
              </button>
            )}
            <button type="button" disabled={busy} onClick={() => setEditing(false)} className={secondary}>
              Cancelar
            </button>
          </div>
        </form>
      ) : (
        (distributes || church.role === 'ADMIN') && (
          <div className="flex flex-wrap gap-2">
            {distributes && (
              <button
                type="button"
                disabled={busy}
                aria-label={`Vagas de ${ministry.name}`}
                onClick={() => {
                  setValue(fixed === null ? '' : String(fixed));
                  setError(null);
                  setEditing(true);
                }}
                className={secondary}
              >
                {fixed === null ? 'Definir vagas' : 'Mudar vagas'}
              </button>
            )}
            {church.role === 'ADMIN' && (
              <button
                type="button"
                disabled={busy}
                aria-label={`Desligar ${ministry.name}`}
                onClick={() => {
                  if (!confirm(`Desligar ${ministry.name} da igreja? Ele volta a ser independente. Nada é apagado.\n\n${CODE_STAYS}`)) return;
                  void run(async () => {
                    await api.leaveChurch(ministry.id);
                    onUnlinked();
                    onChanged();
                  });
                }}
                className={danger}
              >
                Desligar
              </button>
            )}
          </div>
        )
      )}
      <Failure message={error} />
    </li>
  );
};

const ChurchPanel: React.FC<{ church: api.Church; onChanged: () => void }> = ({ church, onChanged }) => {
  const [code, setCode] = useState(church.code);
  const { busy, error, run } = useAction();
  const removal = useAction();
  const [unlinked, setUnlinked] = useState(false);
  useEffect(() => setUnlinked(false), [church.code]);
  // Quem virou visualizador não continua vendo o código que já estava na tela.
  const shown = church.role === 'VIEWER' ? null : code;
  const newCode = () => {
    if (!confirm('O código atual deixa de funcionar. Gerar um novo?')) return;
    void run(async () => {
      setCode(await api.resetChurchCode(church.id));
      onChanged();
    });
  };

  useEffect(() => setCode(church.code), [church.code]);

  return (
    <section className="space-y-3">
      <h4 className="break-words text-base font-extrabold text-slate-900">{church.name}</h4>

      {shown && <CodeBox
        label="Código da igreja"
        code={shown}
        hint="Quem administra um ministério usa este código em Configurações para entrar na igreja."
      >
        {church.role === 'ADMIN' && <button
          type="button"
          disabled={busy}
          onClick={newCode}
          className={secondary}
        >
          <RefreshCw className="h-3.5 w-3.5" /> Gerar novo código
        </button>}
      </CodeBox>}

      <Capacity church={church} />
      {church.role === 'ADMIN' && church.capacity !== undefined && <Requests church={church} onChanged={onChanged} />}

      <div className="space-y-2">
        <p className="text-xs font-bold text-slate-700">Ministérios</p>
        {!church.organizations.length && <p className="text-xs text-slate-500">Nenhum ministério na igreja.</p>}
        <ul className="space-y-2">
          {church.organizations.map((ministry) => (
            <MinistryRow
              key={ministry.id}
              church={church}
              ministry={ministry}
              onChanged={onChanged}
              onUnlinked={() => setUnlinked(true)}
            />
          ))}
        </ul>
        <p className="text-sm font-bold text-slate-900">Total: {people(church.total_people)}</p>
        <p className="text-xs text-slate-500">Quem tem conta e participa de mais de um ministério conta uma vez.</p>
      </div>
      {church.role === 'ADMIN' && unlinked && <CodeSuggestion onNewCode={newCode} />}
      <Failure message={error} />
      <ChurchAdminsList church={church} onChanged={onChanged} onNewCode={newCode} />

      {church.role === 'ADMIN' && (
        <div className="border-t border-slate-200 pt-3">
          <button
            type="button"
            disabled={busy || removal.busy}
            onClick={() => {
              // Só quem tinha plano pago ou isenção ganha o prazo.
              const grace =
                church.exempt || (church.plan && church.plan !== 'free')
                  ? ' Cada um fica 30 dias sem limite para escolher um plano.'
                  : '';
              const question = `Apagar a ${titled(church.name)}?\n\nA igreja será apagada. Os ministérios continuam existindo, independentes, com escalas, músicas e membros.${grace}\n\nNão dá para desfazer.`;
              if (!confirm(question)) return;
              void removal.run(async () => {
                await api.deleteChurch(church.id);
                onChanged();
              });
            }}
            className={`${danger} w-full`}
          >
            Apagar igreja
          </button>
          <Failure message={removal.error} />
        </div>
      )}
    </section>
  );
};

const Panels: React.FC<{ churches: api.Church[]; onChanged: () => void }> = ({ churches, onChanged }) => (
  <>
    {churches.map((church) => (
      <ChurchPanel key={church.id} church={church} onChanged={onChanged} />
    ))}
  </>
);

/** "Minha igreja": só para responsáveis. */
export const MyChurchSheet: React.FC<{ churches: api.Church[]; onChanged: () => void; onClose: () => void }> = ({
  churches,
  onChanged,
  onClose,
}) => (
  <Sheet label="Minha igreja" title="Minha igreja" onClose={onClose}>
    <div className="safe-area-pb min-h-0 space-y-6 overflow-y-auto p-4">
      <Panels churches={churches} onChanged={onChanged} />
    </div>
  </Sheet>
);

/** Tela inicial de quem responde por uma igreja e não está em nenhum ministério. */
export const MyChurchScreen: React.FC<{
  churches: api.Church[];
  onChanged: () => void;
  onMinistry: () => void;
  onInvite: () => void;
  onLogout: () => void;
  onDeleteAccount: () => void;
}> = ({ churches, onChanged, onMinistry, onInvite, onLogout, onDeleteAccount }) => (
  <main className="min-h-screen bg-[#f6f5f2] px-4 py-6 text-slate-900">
    <div className="mx-auto max-w-md space-y-4">
      <h1 className="text-xl font-extrabold tracking-tight">Minha igreja</h1>
      <div className="space-y-6 rounded-2xl border border-slate-200 bg-white p-4">
        <Panels churches={churches} onChanged={onChanged} />
      </div>
      <button type="button" onClick={onMinistry} className={`${primary} w-full`}>
        Criar ou entrar em um ministério
      </button>
      <button type="button" onClick={onInvite} className={`${secondary} w-full`}>
        Tenho um convite de responsável por igreja
      </button>
      <div className="flex flex-wrap justify-center gap-x-6">
        <button type="button" onClick={onLogout} className="min-h-11 text-xs font-bold text-slate-600">
          Sair da conta
        </button>
        <button type="button" onClick={onDeleteAccount} className="min-h-11 text-xs font-bold text-rose-700">
          Excluir minha conta
        </button>
      </div>
      <nav className="flex flex-wrap justify-center gap-x-4 gap-y-2 text-xs font-semibold text-slate-600">
        <a className="underline" href="/termos">Termos de uso</a>
        <a className="underline" href="/privacidade">Privacidade</a>
      </nav>
    </div>
  </main>
);

/** Quem recebeu um convite passa a responder pela igreja. */
export const ChurchInviteSheet: React.FC<{ onAccepted: (churchName: string) => Promise<void>; onClose: () => void }> = ({
  onAccepted,
  onClose,
}) => {
  const [code, setCode] = useState('');
  const [found, setFound] = useState<{ name: string; role: api.ChurchRole } | null>(null);
  const { busy, error, setError, run } = useAction();

  return (
    <Sheet label="Convite de responsável" title="Convite de responsável" initialFocus="input" onClose={onClose}>
      <form
        className="safe-area-pb min-h-0 space-y-3 overflow-y-auto p-4"
        onSubmit={(e) => {
          e.preventDefault();
          const typed = code.trim();
          if (!typed) return setError('Digite o código do convite.');
          void run(async () => {
            if (!found) {
              const match = await api.previewChurchAdminInvite(typed);
              if (!match) throw { message: 'invalid_code' };
              setFound(match);
              return;
            }
            if (!(await api.acceptChurchAdminInvite(typed))) throw { message: 'invalid_code' };
            await onAccepted(found.name);
          });
        }}
      >
        <label className="block text-xs font-bold text-slate-700">
          Código do convite
          <input
            value={code}
            onChange={(e) => {
              setCode(e.target.value.toUpperCase());
              setFound(null);
              setError(null);
            }}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            className={`${field} font-mono tracking-widest`}
          />
        </label>
        {found && (
          <p role="status" className="break-words rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
            Você vai passar a responder pela {titled(found.name)} como {ROLES[found.role]}.
          </p>
        )}
        <Failure message={error} />
        <button type="submit" disabled={busy} className={`${primary} w-full`}>
          {busy ? 'Aguarde…' : found ? 'Aceitar convite' : 'Continuar'}
        </button>
      </form>
    </Sheet>
  );
};
