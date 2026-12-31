import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { ChartColumn, Check, Church, DoorOpen, LogOut, Plus, Settings, ShieldCheck, X } from 'lucide-react';
import { MinistryType, Organization, User } from '../types';
import { roleLabels, say, typeInfo } from '../services/ministry';
import { MinistryLogo } from './MinistryLogo';
import { Avatar } from './Avatar';
import type { Tool, ToolId } from './GroupSheets';
import type { MinistryOption } from './MinistrySwitcher';
import { swipeDirection, type Point } from '../services/swipe';

interface SideMenuProps {
  user: User;
  activeOrg: Organization;
  type: MinistryType;
  /** Atalhos: avisos, aniversariantes, metrônomo, indisponibilidades e perfil. */
  tools: Tool[];
  onTool: (id: ToolId) => void;
  /** Ministérios da conta; vazio no modo local, que tem um só. */
  ministries: MinistryOption[];
  onSelect: (id: string) => void;
  /** Entrar em outro ou criar. */
  onOther: () => void;
  /** Só para quem responde por uma igreja. */
  onOpenChurch?: () => void;
  /** Só para líder e administrador. */
  onPanorama?: () => void;
  onPermissions?: () => void;
  onSettings: () => void;
  /** Sair deste ministério de vez (só na nuvem). */
  onQuit?: () => void;
  onLogout: () => void;
  onClose: () => void;
}

/** Menu do celular, que entra pela esquerda. Fecha no X, fora dele, com Esc ou arrastando de volta. */
export const SideMenu: React.FC<SideMenuProps> = ({
  user,
  activeOrg,
  type,
  tools,
  onTool,
  ministries,
  onSelect,
  onOther,
  onOpenChurch,
  onPanorama,
  onPermissions,
  onSettings,
  onQuit,
  onLogout,
  onClose,
}) => {
  const ref = useRef<HTMLDialogElement>(null);
  const start = useRef<Point | null>(null);

  useEffect(() => {
    const dialog = ref.current!;
    const opener = document.activeElement as HTMLElement | null;
    dialog.showModal();
    return () => {
      dialog.close();
      opener?.focus();
    };
  }, []);

  const run = (action: () => void) => () => {
    onClose();
    action();
  };

  const list: MinistryOption[] = ministries.length
    ? ministries
    : [{ id: activeOrg.id, name: activeOrg.name, churchName: activeOrg.churchName, role: user.role, type }];
  const name = user.name.replace(' (Você)', '');
  const item = 'flex min-h-12 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-semibold';

  return createPortal(
    <dialog
      ref={ref}
      aria-label="Menu"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClose={() => !ref.current?.open && onClose()}
      onClick={(e) => e.target === ref.current && onClose()}
      onTouchStart={(e) => {
        start.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
      }}
      onTouchEnd={(e) => {
        const end = { x: e.changedTouches[0].clientX, y: e.changedTouches[0].clientY };
        if (start.current && swipeDirection(start.current, end) === 'left') onClose();
        start.current = null;
      }}
      className="fixed inset-y-0 left-0 m-0 h-dvh max-h-dvh w-[82vw] max-w-xs flex-col overflow-hidden rounded-r-2xl border-r border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-900/60 transition-transform duration-200 starting:open:-translate-x-full open:flex"
    >
      <div className="shrink-0 border-b border-slate-200 bg-slate-50 px-4 pb-4 pt-[calc(1rem+env(safe-area-inset-top))]">
        <div className="flex items-start gap-3">
          <Avatar user={user} className="h-12 w-12 rounded-xl bg-indigo-600 text-sm text-white" />
          <div className="min-w-0 flex-1">
            <p className="break-words text-sm font-extrabold text-slate-900">{name}</p>
            {user.email && <p className="break-all text-[11px] text-slate-500">{user.email}</p>}
            <p className="text-[11px] text-slate-500">{roleLabels(type)[user.role]}</p>
          </div>
          <button type="button" aria-label="Fechar menu" onClick={onClose} className="shrink-0 rounded-lg p-2 text-slate-500">
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-1 overflow-y-auto p-2">
        {onOpenChurch && (
          <button type="button" onClick={run(onOpenChurch)} className={`${item} bg-teal-700 text-white`}>
            <Church className="h-4 w-4" /> Visão da igreja
          </button>
        )}
        <p className="px-3 pt-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">
          {say(type, 'Seus ministérios')}
        </p>
        {list.map((ministry) => {
          const active = ministry.id === activeOrg.id;
          return (
            <button
              key={ministry.id}
              type="button"
              aria-current={active || undefined}
              onClick={run(() => {
                if (!active) onSelect(ministry.id);
              })}
              className={`flex min-h-14 w-full items-center gap-3 rounded-lg border px-3 py-2 text-left ${
                active ? 'border-indigo-500 bg-indigo-50' : 'border-transparent hover:bg-slate-50'
              }`}
            >
              {active && <MinistryLogo org={activeOrg} size="sm" className="rounded-xl" />}
              <span className="min-w-0 flex-1">
                <span className="block break-words text-sm font-bold text-slate-900">{ministry.name}</span>
                <span className="block break-words text-[11px] text-slate-500">
                  {[typeInfo(ministry.type).label, ministry.churchName].filter(Boolean).join(' · ')}
                </span>
              </span>
              {active && <Check aria-label="Atual" className="h-4 w-4 shrink-0 text-indigo-600" />}
            </button>
          );
        })}
        <button type="button" onClick={run(onOther)} className={`${item} text-indigo-700`}>
          <Plus className="h-4 w-4" /> Entrar em outro ou criar
        </button>
        {onPanorama && (
          <button type="button" onClick={run(onPanorama)} className={`${item} text-slate-700`}>
            <ChartColumn className="h-4 w-4 text-indigo-600" /> Panorama de escalas
          </button>
        )}
        {onPermissions && (
          <button type="button" onClick={run(onPermissions)} className={`${item} text-slate-700`}>
            <ShieldCheck className="h-4 w-4 text-indigo-600" /> Permissões
          </button>
        )}
        {tools.length > 0 && (
          <div className="mt-2 pt-2">
            <p className="px-3 pt-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">Atalhos</p>
            {tools.map(({ id, label, icon: Icon }) => (
              <button key={id} type="button" aria-haspopup="dialog" onClick={run(() => onTool(id))} className={`${item} text-slate-700`}>
                <Icon className="h-4 w-4 text-indigo-600" /> {label}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="safe-area-pb shrink-0 space-y-1 border-t border-slate-200 p-2">
        <button type="button" onClick={run(onSettings)} className={`${item} text-slate-700`}>
          <Settings className="h-4 w-4" /> Configurações
        </button>
        {onQuit && (
          <button type="button" onClick={run(onQuit)} className={`${item} text-slate-700`}>
            <DoorOpen className="h-4 w-4" /> {say(type, 'Sair deste ministério')}
          </button>
        )}
        <button type="button" onClick={run(onLogout)} className={`${item} text-rose-700`}>
          <LogOut className="h-4 w-4" /> Sair da conta
        </button>
      </div>
    </dialog>,
    document.body,
  );
};
