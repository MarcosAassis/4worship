// Seção "Plano" das Configurações. Quem assina e gerencia é o administrador do ministério.
import React, { useEffect, useRef, useState } from 'react';
import { money, PERIODS, PLANS, priceText, savingPercent, TRIAL_DAYS, type PeriodId } from '../config/legal';
import { fetchApiHealth } from '../services/musicSearchApi';
import { PeriodPicker } from './PeriodPicker';
import { titled } from './Churches';
import { MoreSeats } from './SeatRequests';
import { churchSubscriptionNotice, isAlive, loadBilling, openBilling, type BillingReturn, type BillingStatus, type PlanId } from './billing';

const PLAN_INFO: Record<PlanId, (typeof PLANS)[number]> = { free: PLANS[0], up_to_25: PLANS[1], unlimited: PLANS[2] };
const CONFIRMED = ['trialing', 'active'];
const date = (value: string) => new Date(value).toLocaleDateString('pt-BR');
const wait = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

function subscriptionText(sub: NonNullable<BillingStatus['subscription']>): string {
  // Banco sem a migração 000800 não informa o período: aí não se afirma valor.
  const price = sub.plan && sub.period ? ` ${priceText(PLAN_INFO[sub.plan], sub.period)}` : '';
  if (!['canceled', 'incomplete', 'incomplete_expired'].includes(sub.status) && sub.cancel_at) {
    return `Cancelada: vale até ${date(sub.cancel_at)} e não renova.`;
  }
  switch (sub.status) {
    case 'trialing':
      // Teste grátis ou período já pago por outro administrador: nos dois, a cobrança começa nesta data.
      return sub.trial_end
        ? `Primeira cobrança em ${date(sub.trial_end)}${price && `,${price}`}. Até lá, nada é cobrado nesta assinatura.`
        : 'Ainda sem cobrança.';
    case 'active':
      return sub.current_period_end ? `Ativa. Renova em ${date(sub.current_period_end)}${price && `:${price}`}.` : 'Ativa.';
    case 'past_due':
      return 'Pagamento atrasado. O plano continua valendo enquanto o Stripe tenta cobrar.';
    case 'unpaid':
    case 'paused':
      return 'Suspensa: o plano pago não está valendo.';
    case 'incomplete':
      return 'O pagamento não foi concluído.';
    default:
      return 'Assinatura encerrada.';
  }
}

const primary =
  'rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-50';

export const PlanSection: React.FC<{
  organizationId: string;
  /** Muda quando a equipe muda, para recontar. */
  teamSize: number;
  /** Muda quando algo muda na igreja (vagas, entrada, saída). */
  churchVersion: number;
  returned: BillingReturn | null;
  /** Grava o que estiver pendente antes de sair para o Stripe. */
  flush: () => Promise<unknown>;
}> = ({ organizationId, teamSize, churchVersion, returned, flush }) => {
  const [status, setStatus] = useState<BillingStatus | null>(null);
  const [payments, setPayments] = useState(false);
  const [periods, setPeriods] = useState<Partial<Record<PlanId, string[]>>>({});
  const [period, setPeriod] = useState<PeriodId>('monthly');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<'waiting' | 'done' | 'late'>('waiting');
  const [deferred, setDeferred] = useState<{ url: string; at: number } | null>(null);
  const section = useRef<HTMLElement>(null);

  useEffect(() => {
    let alive = true;
    void loadBilling(organizationId).then((next) => alive && setStatus(next));
    return () => {
      alive = false;
    };
  }, [organizationId, teamSize, churchVersion]);

  useEffect(() => {
    void fetchApiHealth().then((health) => {
      setPayments(Boolean(health.billing));
      setPeriods(health.billingPeriods ?? {});
    });
    // Voltar do Stripe pelo botão do navegador não pode deixar os botões travados.
    const unlock = () => setBusy(null);
    window.addEventListener('pageshow', unlock);
    return () => window.removeEventListener('pageshow', unlock);
  }, []);

  // Depois do pagamento o aviso do Stripe leva alguns segundos: consulta até aparecer.
  useEffect(() => {
    if (returned !== 'success' && returned !== 'portal') return;
    let alive = true;
    void (async () => {
      for (const delay of returned === 'success' ? [0, 2, 2, 3, 3, 5, 5, 10, 10, 20] : [0, 3, 5]) {
        await wait(delay * 1000);
        if (!alive) return;
        const next = await loadBilling(organizationId);
        if (!alive) return;
        if (!next) continue;
        setStatus(next);
        // Enquanto a troca de pagador não chega, a assinatura gravada ainda é a do anterior.
        const paid = next.is_payer && CONFIRMED.includes(next.subscription?.status ?? '');
        if (returned === 'success' && paid) return setConfirmation('done');
      }
      setConfirmation('late');
    })();
    return () => {
      alive = false;
    };
  }, [returned, organizationId]);

  const loaded = Boolean(status);
  useEffect(() => {
    if (returned && loaded) section.current?.scrollIntoView({ block: 'start' });
  }, [returned, loaded]);

  if (!status) return null;

  const go = async (path: 'checkout' | 'portal', plan?: PlanId) => {
    setBusy(plan ?? path);
    setError(null);
    setDeferred(null);
    await flush();
    const result = await openBilling(path, { organizationId, plan, ...(plan && { period }) });
    if (result.url && !result.firstChargeAt) return window.location.assign(result.url);
    setBusy(null);
    // Quem assume um período já pago lê a data antes de seguir para o Stripe.
    if (result.url) return setDeferred({ url: result.url, at: result.firstChargeAt! });
    setError(result.error!);
    if (result.code === 'already_subscribed' || result.code === 'not_payer') {
      setStatus((await loadBilling(organizationId)) ?? status);
    }
  };

  const exempt = Boolean(status.exempt_until && new Date(status.exempt_until) > new Date());
  const sub = status.subscription;
  const admin = status.can_manage_billing;
  const alive = isAlive(status);
  const left = admin && alive && Boolean(status.payer_left);
  const otherPays = admin && alive && !status.is_payer && !status.payer_left;
  // Assinatura de outro administrador que não vai renovar também pode ser substituída.
  const ending = otherPays && Boolean(sub?.cancel_at);
  // Dentro de uma igreja as vagas vêm dela: aqui não se assina.
  const church = status.church;
  const fromChurch = status.limit_source === 'church' && Boolean(church);
  // Igreja sem limite não tem o que pedir.
  const canAsk = admin && Boolean(church) && church!.capacity !== null;
  const askChurch = 'Para ter mais vagas, fale com quem responde pela igreja.';
  const stillCharged = church ? churchSubscriptionNotice(status) : null;
  const offers = admin && payments && status.enforced && !exempt && !church && (!alive || left || ending);
  const manage = admin && payments && Boolean(status.is_payer) && Boolean(sub);
  const until = sub?.cancel_at ?? sub?.current_period_end;
  const plan = PLAN_INFO[status.plan] ?? PLAN_INFO.free;
  // Servidor antigo não manda a lista: só o mensal existe.
  const offered = (id: PlanId) => periods[id] ?? ['monthly'];
  const choices = PERIODS.map((item) => item.id).filter((id) => offered('up_to_25').includes(id) || offered('unlimited').includes(id));
  const chosen = PERIODS.find((item) => item.id === period)!;
  const notice =
    returned === 'success'
      ? {
          waiting: 'Confirmando o pagamento…',
          done: 'Assinatura confirmada. Obrigado!',
          late: 'A confirmação ainda não chegou. Pode levar alguns minutos: abra esta tela de novo mais tarde.',
        }[confirmation]
      : returned === 'cancel'
        ? 'Você saiu do pagamento sem concluir. Nada mudou.'
        : returned === 'portal'
          ? 'As mudanças feitas no portal podem levar alguns instantes para aparecer aqui.'
          : null;

  return (
    <section ref={section} aria-labelledby="secao-plano" className="space-y-3 border-t border-slate-200 pt-5">
      <p id="secao-plano" className="text-sm font-bold text-slate-900">Plano</p>
      {notice && (
        <p role="status" className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-800">
          {notice}
        </p>
      )}
      <div className="space-y-1 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
        <p className="break-words text-sm font-bold text-slate-900">
          {fromChurch
            ? `Vagas da ${titled(church!.name)}`
            : status.enforced || status.plan !== 'free'
              ? plan.name
              : 'Sem limite no momento'}
        </p>
        <p>
          {status.limit === null
            ? `${status.people} ${status.people === 1 ? 'pessoa' : 'pessoas'} na equipe, sem limite.`
            : `${status.people} de ${status.limit} ${status.limit === 1 ? 'pessoa' : 'pessoas'} na equipe.`}
        </p>
        {church && (
          <p>
            {church.seats === null
              ? 'Este ministério divide as vagas livres da igreja.'
              : `Vagas fixas para este ministério: ${church.seats}.`}{' '}
            {church.used !== undefined && church.used < status.people &&
              `Vagas em uso aqui: ${church.used}; quem já usa vaga em outro ministério da igreja não conta de novo. `}
            {!canAsk && askChurch}
          </p>
        )}
        {stillCharged && <p className="font-bold text-amber-700">{stillCharged}</p>}
        {status.limit_source === 'grace' && status.grace_until && (
          <p className="font-bold text-amber-700">
            A igreja foi desfeita: sem limite até {date(status.grace_until)}. Escolha um plano até lá.
          </p>
        )}
        {exempt && (
          <p className="font-bold text-emerald-700">
            {status.enforced
              ? `Ministério isento de cobrança até ${date(status.exempt_until!)}.`
              : 'Ministério isento: o prazo começa quando os planos passarem a valer.'}
          </p>
        )}
        {!status.enforced && !exempt && <p>Os limites dos planos ainda não estão valendo.</p>}
        {status.limit !== null && status.people >= status.limit && (
          <p className="font-bold text-amber-700">
            {fromChurch ? 'Sem vagas: não entra gente nova.' : 'Limite atingido: não entra gente nova neste plano.'}
          </p>
        )}
        {sub && !left && <p>{subscriptionText(sub)}</p>}
        {otherPays && <p>Assinatura paga por {status.payer_name || 'outro administrador'}.</p>}
        {left && (
          <p className="font-bold text-amber-700">
            A assinatura não será renovada.{until && ` O plano vale até ${date(until)}.`}
            {offers && ' Assine com o seu cartão para continuar.'}
          </p>
        )}
      </div>

      {canAsk && <MoreSeats key={churchVersion} organizationId={organizationId} fallback={<p className="text-xs text-slate-600">{askChurch}</p>} />}

      {offers && <PeriodPicker value={period} available={choices} onChange={setPeriod} />}
      {offers && (
        <div className="grid gap-2 sm:grid-cols-2">
          {(['up_to_25', 'unlimited'] as const).map((id) => {
            const offer = PLAN_INFO[id];
            const tooMany = id === 'up_to_25' && status.people > 25;
            const unavailable = !offered(id).includes(period);
            const saving = savingPercent(offer, period);
            return (
              <div key={id} className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-3">
                <div className="flex-1">
                  <p className="text-xs font-bold text-slate-900">{offer.name}</p>
                  <p className="text-[11px] text-slate-500">{offer.people}</p>
                  {unavailable ? (
                    <p className="mt-1 text-[11px] font-semibold text-slate-500">Não há opção {chosen.name.toLowerCase()} neste plano.</p>
                  ) : (
                    <>
                      <p className="mt-1 text-lg font-black text-slate-900">
                        {money(offer.cents[period])}
                        <span className="text-[11px] font-semibold text-slate-500"> {chosen.every}</span>
                      </p>
                      {saving > 0 && <p className="text-[11px] font-bold text-emerald-700">Economize {saving}% em relação ao mensal</p>}
                    </>
                  )}
                  {tooMany && <p className="text-[11px] font-semibold text-amber-700">A equipe já passa de 25 pessoas.</p>}
                </div>
                <button type="button" className={primary} disabled={tooMany || unavailable || busy !== null} onClick={() => void go('checkout', id)}>
                  {busy === id ? 'Abrindo…' : `Assinar ${offer.name}`}
                </button>
              </div>
            );
          })}
        </div>
      )}
      {offers && (
        <p className="text-[11px] leading-relaxed text-slate-500">
          {status.trial_available && `${TRIAL_DAYS} dias de teste grátis. `}
          Preço promocional de lançamento. O valor do período é cobrado à vista e renova automaticamente até o
          cancelamento. O pagamento é feito no Stripe.{' '}
          <a className="underline" href="/termos" target="_blank" rel="noreferrer">Condições</a>
        </p>
      )}
      {deferred && (
        <div ref={(box) => box?.scrollIntoView({ block: 'nearest' })} role="status" className="space-y-2 rounded-xl border border-indigo-200 bg-indigo-50 p-3 text-xs text-indigo-800">
          <p className="font-semibold">
            O período atual já está pago: a sua primeira cobrança será em {new Date(deferred.at * 1000).toLocaleDateString('pt-BR')}.
          </p>
          <button type="button" className={primary} onClick={() => window.location.assign(deferred.url)}>
            Continuar para o pagamento
          </button>
        </div>
      )}
      {manage && (
        <button type="button" className={primary} disabled={busy !== null} onClick={() => void go('portal')}>
          {busy === 'portal' ? 'Abrindo…' : 'Gerenciar assinatura'}
        </button>
      )}
      {!admin && status.enforced && !exempt && !church && (
        <p className="text-[11px] text-slate-500">
          Só o administrador do ministério assina e paga. Quem entra por convite não paga nada.
        </p>
      )}
      {error && <p role="alert" className="text-xs font-semibold text-rose-700">{error}</p>}
    </section>
  );
};
