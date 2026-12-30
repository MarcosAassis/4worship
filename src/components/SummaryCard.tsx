import React from 'react';
import { ChevronRight } from 'lucide-react';

/** Cartão curto do Resumo: ícone em um quadrado, título e linha de apoio. Sem onClick, é só leitura. */
export const SummaryCard: React.FC<{
  icon: React.ElementType;
  title: string;
  /** Cores do quadrado do ícone. */
  tone?: string;
  onClick?: () => void;
  disabled?: boolean;
  /** Cartão que abre e fecha. */
  expanded?: boolean;
  wide?: boolean;
  children: React.ReactNode;
}> = ({ icon: Icon, title, tone = 'bg-indigo-50 text-indigo-700', onClick, disabled, expanded, wide, children }) => {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      {...(onClick ? { type: 'button' as const, onClick, disabled, 'aria-expanded': expanded } : {})}
      className={`flex min-h-16 w-full min-w-0 items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3 text-left shadow-xs ${
        onClick ? 'touch-manipulation hover:border-indigo-300 disabled:cursor-default disabled:bg-slate-50 disabled:hover:border-slate-200' : ''
      } ${wide ? 'sm:col-span-2' : ''}`}
    >
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center self-start rounded-xl ${tone}`}>
        <Icon className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-bold text-slate-900">{title}</span>
        <span className="block break-words text-xs text-slate-600">{children}</span>
      </span>
      {onClick && !disabled && (
        <ChevronRight
          className={`h-4 w-4 shrink-0 text-slate-400 ${expanded === undefined ? '' : expanded ? '-rotate-90' : 'rotate-90'}`}
        />
      )}
    </Tag>
  );
};
