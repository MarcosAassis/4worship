// Igreja: uma camada opcional acima dos ministérios (migração 002200).
import React, { useEffect, useState } from 'react';
import { Check, Copy, RefreshCw, UserPlus } from 'lucide-react';
import { Sheet } from '../components/Sheet';
import { say } from '../services/ministry';
import type { MinistryType } from '../types';
import { churchSubscriptionNotice, loadBilling } from './billing';
import * as api from './db';
import { errorMessage } from './supabase';

export const field =
  'mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20';
export const primary = 'min-h-11 rounded-xl bg-indigo-600 px-4 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50';
export const secondary =
  'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50';
export const danger = 'min-h-11 rounded-xl border border-rose-200 px-4 text-xs font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-50';

export const link = 'block min-h-11 text-left text-xs font-bold text-indigo-700 underline';

export const ROLES: Record<api.ChurchRole, string> = { ADMIN: 'Administrador', MEMBER: 'Membro', VIEWER: 'Visualizador' };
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
export const PLAN_NAMES = {
  free: 'Grátis',
  up_to_25: 'Até 25',
  up_to_40: 'Até 40',
  up_to_50: 'Até 50',
  up_to_60: 'Até 60',
  unlimited: 'Ilimitado',
};
export const seatsText = (count: number) => `${count} ${count === 1 ? 'vaga' : 'vagas'}`;

export const people = (count: number) => `${count} ${count === 1 ? 'pessoa' : 'pessoas'}`;
/** "Igreja X", sem repetir a palavra quando o nome já começa com ela. */
export const titled = (name: string) => (/^igreja\b/i.test(name) ? name : `Igreja ${name}`);

export const CodeBox: React.FC<{ label: string; code: string; hint: string; children?: React.ReactNode }> = ({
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
export function useAction() {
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

export const Failure: React.FC<{ message: string | null }> = ({ message }) =>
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

  // Também quando a ligação é desfeita na visão da igreja.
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
              {churches.some((c) => c.code) ? 'O código está na visão da igreja.' : 'Peça o código a quem responde pela igreja.'}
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
          Abrir a visão da igreja
        </button>
      )}
      <button type="button" onClick={onOpenInvite} className={link}>
        Tenho um convite de responsável por igreja
      </button>
    </section>
  );
};

export const CODE_STAYS = 'O código atual da igreja continua valendo: depois, você pode gerar um novo.';

/** Depois de tirar o acesso de alguém que pode ter visto o código. */
export const CodeSuggestion: React.FC<{ onNewCode: () => void }> = ({ onNewCode }) => (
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
export const ChurchAdminsList: React.FC<{ church: api.Church; onChanged: () => void; onNewCode: () => void }> = ({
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

/** Ministérios pedindo para entrar. Só o administrador da igreja responde. */
export const Requests: React.FC<{ church: api.Church; onChanged: () => void; onCount: (count: number) => void }> = ({
  church,
  onChanged,
  onCount,
}) => {
  const [requests, setRequests] = useState<api.ChurchRequest[]>([]);
  const { busy, error, setError, run } = useAction();

  const load = () => api.churchRequests(church.id).then((list) => setRequests(list ?? []));
  useEffect(() => onCount(requests.length), [requests.length]);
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

  if (!requests.length && !error) return <p className="text-sm text-slate-500">Nenhum pedido esperando resposta.</p>;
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
