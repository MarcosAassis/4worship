import React, { useEffect, useState } from 'react';
import { Bell, Smartphone } from 'lucide-react';
import { canInstall, install, isIos, isStandalone, onInstallChange } from '../services/pwa';
import { DEFAULT_TIME_ZONE } from '../services/dates';
import { disablePush, enablePush, pushEnabled, pushSupported, serverPushKey } from './push';

const ZONES: [string, string][] = [
  ['America/Sao_Paulo', 'Brasília / São Paulo'],
  ['America/Manaus', 'Manaus'],
  ['America/Cuiaba', 'Cuiabá'],
  ['America/Rio_Branco', 'Rio Branco'],
  ['America/Noronha', 'Fernando de Noronha'],
  ['Europe/Lisbon', 'Lisboa'],
];

const button = 'rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50';
const plain = 'rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 disabled:opacity-50';

type PushState =
  | { kind: 'loading' | 'unsupported' | 'server-off' | 'unreachable' | 'blocked' }
  | { kind: 'ready'; publicKey: string; on: boolean };

function PushSection() {
  const [state, setState] = useState<PushState>({ kind: 'loading' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = async () => {
    const server = await serverPushKey();
    if (!server) return setState({ kind: 'unreachable' });
    if (!server.publicKey) return setState({ kind: 'server-off' });
    if (!pushSupported()) return setState({ kind: 'unsupported' });
    if (Notification.permission === 'denied') return setState({ kind: 'blocked' });
    setState({ kind: 'ready', publicKey: server.publicKey, on: await pushEnabled().catch(() => false) });
  };

  useEffect(() => void refresh(), []);

  const toggle = async (publicKey: string, on: boolean) => {
    setBusy(true);
    setError(on ? await disablePush().then(() => null, () => 'Não foi possível desativar.') : await enablePush(publicKey));
    await refresh();
    setBusy(false);
  };

  const explain: Record<string, string> = {
    loading: 'Verificando…',
    'server-off': 'As notificações ainda não estão ligadas no servidor deste app.',
    unreachable: 'Não foi possível verificar agora: o servidor não respondeu.',
    unsupported: isIos() && !isStandalone()
      ? 'No iPhone e no iPad, instale o app na tela de início e abra por lá para ativar.'
      : 'Este navegador não tem suporte a notificações.',
    blocked: 'As notificações estão bloqueadas nas permissões deste site no navegador.',
  };

  return (
    <section className="space-y-2 border-t border-slate-200 pt-5">
      <p className="flex items-center gap-2 text-sm font-bold text-slate-900">
        <Bell className="h-4 w-4 text-indigo-600" /> Notificações neste aparelho
      </p>
      {state.kind === 'ready' ? (
        <>
          <p className="text-xs text-slate-500">
            {state.on
              ? 'Ativadas: você recebe aviso de escala nova, ensaio, recados, substituição e lembrete na véspera.'
              : 'Receba aviso de escala nova, ensaio, recados, substituição e lembrete na véspera.'}
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => toggle(state.publicKey, state.on)}
            className={state.on ? plain : button}
          >
            {state.on ? 'Desativar notificações' : 'Ativar notificações'}
          </button>
        </>
      ) : (
        <p className="text-xs text-slate-500">{explain[state.kind]}</p>
      )}
      {error && <p role="alert" className="text-xs font-semibold text-rose-700">{error}</p>}
    </section>
  );
}

function InstallSection() {
  const [, setVersion] = useState(0);
  useEffect(() => onInstallChange(() => setVersion((v) => v + 1)), []);
  return (
    <section className="space-y-2 border-t border-slate-200 pt-5">
      <p className="flex items-center gap-2 text-sm font-bold text-slate-900">
        <Smartphone className="h-4 w-4 text-indigo-600" /> App no celular
      </p>
      {isStandalone() ? (
        <p className="text-xs text-slate-500">Você está usando o app instalado.</p>
      ) : canInstall() ? (
        <button type="button" onClick={() => void install()} className={button}>
          Instalar o 4worship
        </button>
      ) : (
        <p className="text-xs text-slate-500">
          {isIos()
            ? 'No Safari, toque em Compartilhar e depois em “Adicionar à Tela de Início”.'
            : 'No menu do navegador, escolha “Instalar app” ou “Adicionar à tela inicial”.'}
        </p>
      )}
    </section>
  );
}

export function DeviceSettings({
  timeZone = DEFAULT_TIME_ZONE,
  onChangeTimeZone,
}: {
  timeZone?: string;
  /** Só para a liderança. */
  onChangeTimeZone?: (zone: string) => void;
}) {
  const zones = ZONES.some(([id]) => id === timeZone) ? ZONES : [...ZONES, [timeZone, timeZone] as [string, string]];
  return (
    <>
      <InstallSection />
      <PushSection />
      {onChangeTimeZone && (
        <section className="space-y-2 border-t border-slate-200 pt-5">
          <label className="block text-sm font-bold text-slate-900" htmlFor="org-zone">
            Fuso horário do ministério
          </label>
          <p className="text-xs text-slate-500">Vale para as datas, o fim do link de confirmação e as faltas.</p>
          <select
            id="org-zone"
            value={timeZone}
            onChange={(e) => onChangeTimeZone(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900"
          >
            {zones.map(([id, label]) => (
              <option key={id} value={id}>{label}</option>
            ))}
          </select>
        </section>
      )}
    </>
  );
}
