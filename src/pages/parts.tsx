import React from 'react';
import { LEGAL_DATE, TERMS_VERSION } from '../config/legal';

export const DraftNotice = () => (
  <p role="note" className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-800">
    Rascunho: este texto ainda não passou por revisão jurídica e pode mudar. Versão {TERMS_VERSION}, de {LEGAL_DATE}.
  </p>
);

export const Title = ({ children }: { children: React.ReactNode }) => (
  <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">{children}</h1>
);

export const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <section className="space-y-2">
    <h2 className="pt-3 text-base font-bold text-slate-900">{title}</h2>
    <div className="space-y-2 text-sm leading-relaxed text-slate-600">{children}</div>
  </section>
);

export const List = ({ items }: { items: React.ReactNode[] }) => (
  <ul className="list-disc space-y-1 pl-5">
    {items.map((item, index) => (
      <li key={index}>{item}</li>
    ))}
  </ul>
);
