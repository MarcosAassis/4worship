import React from 'react';
import { Check, Plus } from 'lucide-react';
import { MinistryType, UserRole } from '../types';
import { roleLabels, typeInfo, say } from '../services/ministry';
import { Sheet } from './Sheet';

export interface MinistryOption {
  id: string;
  name: string;
  churchName?: string;
  role: UserRole;
  type: MinistryType;
}

interface MinistrySwitcherProps {
  ministries: MinistryOption[];
  activeId: string;
  onSelect: (id: string) => void;
  onOther: () => void;
  onClose: () => void;
}

/** Lista dos ministérios da conta: um toque troca. */
export const MinistrySwitcher: React.FC<MinistrySwitcherProps> = ({ ministries, activeId, onSelect, onOther, onClose }) => {
  const title = say(ministries.find((m) => m.id === activeId)?.type ?? 'music', 'Trocar de ministério');
  return (
  <Sheet label={title} title={title} onClose={onClose}>
    <div className="safe-area-pb min-h-0 space-y-1 overflow-y-auto p-2">
      {ministries.map((ministry) => {
        const active = ministry.id === activeId;
        return (
          <button
            key={ministry.id}
            type="button"
            aria-current={active || undefined}
            onClick={() => {
              onClose();
              if (!active) onSelect(ministry.id);
            }}
            className={`flex min-h-14 w-full items-center gap-2 rounded-lg border px-3 py-2 text-left ${
              active ? 'border-indigo-500 bg-indigo-50' : 'border-slate-200 bg-white hover:bg-slate-50'
            }`}
          >
            <span className="min-w-0 flex-1">
              <span className="block break-words text-sm font-bold text-slate-900">{ministry.name}</span>
              <span className="block break-words text-[11px] text-slate-500">
                {[typeInfo(ministry.type).label, roleLabels(ministry.type)[ministry.role], ministry.churchName].filter(Boolean).join(' · ')}
              </span>
            </span>
            {active && <Check aria-label="Atual" className="h-4 w-4 shrink-0 text-indigo-600" />}
          </button>
        );
      })}
      <button
        type="button"
        onClick={() => {
          onClose();
          onOther();
        }}
        className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-xs font-bold text-indigo-700"
      >
        <Plus className="h-4 w-4" /> Entrar em outro ou criar
      </button>
    </div>
  </Sheet>
  );
};
