import React from 'react';
import { CheckCircle2 } from 'lucide-react';
import { ScheduleMember } from '../types';
import { teamProgress } from '../services/roster';

/** "3 de 5 confirmados" com barra; a frase diz tudo, a barra é só apoio. */
export const TeamProgress: React.FC<{ members: ScheduleMember[] }> = ({ members }) => {
  const { total, confirmed, declined, text } = teamProgress(members);
  const done = total > 0 && confirmed === total;
  return (
    <div className="space-y-1">
      <p className="flex flex-wrap items-center gap-x-2 text-xs font-bold">
        <span className={`flex items-center gap-1 ${done ? 'text-emerald-700' : 'text-slate-700'}`}>
          <CheckCircle2 className="h-3.5 w-3.5" />
          {text}
        </span>
        {declined > 0 && (
          <span className="text-rose-700">
            {declined} {declined === 1 ? 'recusa' : 'recusas'}
          </span>
        )}
      </p>
      {total > 0 && (
        <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
          <div className="h-full rounded-full bg-emerald-500" style={{ width: `${(confirmed / total) * 100}%` }} />
        </div>
      )}
    </div>
  );
};
