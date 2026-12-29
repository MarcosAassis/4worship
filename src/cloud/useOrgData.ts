import { useCallback, useEffect, useRef, useState } from 'react';
import type { User, WorshipEvent } from '../types';
import * as api from './db';
import { rehearsalChanged } from './diff';
import { notifyRehearsal } from './server';
import { errorMessage } from './supabase';

interface PendingEvent {
  prev: WorshipEvent;
  next: WorshipEvent;
}

/**
 * Dados do ministério ativo. A tela muda na hora, as gravações saem em fila e,
 * se o banco recusar, a tela volta a mostrar o que está gravado.
 */
export function useOrgData(orgId: string | null, showToast: (msg: string) => void, onLost: () => void) {
  const [data, setData] = useState<api.OrgData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(0);

  const dataRef = useRef<api.OrgData | null>(null);
  const orgRef = useRef(orgId);
  orgRef.current = orgId;
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const busy = useRef(0);
  const version = useRef(0);
  const pending = useRef(new Map<string, PendingEvent>());
  const timers = useRef(new Map<string, number>());

  const put = useCallback((next: api.OrgData | null) => {
    dataRef.current = next;
    setData(next);
  }, []);

  const reload = useCallback(async () => {
    const id = orgRef.current;
    if (!id) return;
    const startedAt = (version.current += 1);
    try {
      await queue.current;
      const next = await api.loadOrg(id);
      // Outra carga ou gravação começou no meio: este retrato já está velho.
      if (startedAt !== version.current || id !== orgRef.current || pending.current.size) return;
      if (!next) return onLost();
      put(next);
      setLoadError(null);
    } catch (error) {
      if (startedAt !== version.current) return;
      setLoadError(errorMessage(error));
      if (dataRef.current) showToast('Não foi possível atualizar os dados.');
    }
  }, [onLost, put, showToast]);

  useEffect(() => {
    put(null);
    setLoadError(null);
    void reload();
    const refresh = () => document.visibilityState === 'visible' && void reload();
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    const timer = window.setInterval(refresh, 60_000);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
      window.clearInterval(timer);
    };
  }, [orgId, put, reload]);

  /** Enfileira uma gravação. Devolve false (e avisa) quando o banco recusa. */
  const write = useCallback(
    (task: () => Promise<unknown>): Promise<boolean> => {
      version.current += 1;
      busy.current += 1;
      setSaving(busy.current);
      const result = queue.current.then(async () => {
        try {
          await task();
          return true;
        } catch (error) {
          showToast(`Não salvo. ${errorMessage(error)}`);
          // Edições ainda não enviadas partiam do que foi recusado: a tela volta ao banco.
          timers.current.forEach((timer) => window.clearTimeout(timer));
          pending.current.clear();
          return false;
        } finally {
          busy.current -= 1;
          setSaving(busy.current);
        }
      });
      queue.current = result;
      void result.then((ok) => !ok && reload());
      return result;
    },
    [reload, showToast],
  );

  const flushEvent = useCallback(
    (id: string): Promise<boolean> => {
      window.clearTimeout(timers.current.get(id));
      const change = pending.current.get(id);
      if (!change) return queue.current.then(() => true);
      pending.current.delete(id);
      return write(() => api.saveEventChanges(change.prev, change.next)).then((ok) => {
        if (ok && rehearsalChanged(change.prev, change.next)) notifyRehearsal(id);
        return ok;
      });
    },
    [write],
  );

  /** Junta as teclas digitadas em uma gravação só. */
  const saveEvent = useCallback(
    (next: WorshipEvent) => {
      const current = dataRef.current;
      const shown = current?.events.find((e) => e.id === next.id);
      if (!current || !shown) return;
      put({ ...current, events: current.events.map((e) => (e.id === next.id ? next : e)) });
      version.current += 1;
      pending.current.set(next.id, { prev: pending.current.get(next.id)?.prev ?? shown, next });
      window.clearTimeout(timers.current.get(next.id));
      timers.current.set(next.id, window.setTimeout(() => void flushEvent(next.id), 500));
    },
    [flushEvent, put],
  );

  const flushAll = useCallback(async () => {
    for (const id of [...pending.current.keys()]) void flushEvent(id);
    await queue.current;
  }, [flushEvent]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (pending.current.size || busy.current) e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  /** Grava e só então relê o banco. */
  const commit = useCallback(
    async (task: () => Promise<unknown>) => {
      const ok = await write(task);
      if (ok) await reload();
      return ok;
    },
    [reload, write],
  );

  const saveMember = useCallback(
    (next: User) => {
      const current = dataRef.current;
      const prev = current?.users.find((u) => u.id === next.id);
      if (!current || !prev) return;
      put({ ...current, users: current.users.map((u) => (u.id === next.id ? next : u)) });
      const result = write(() => api.saveMemberChanges(prev, next));
      // Recusado ou sem internet: a tela não continua mostrando o que não foi gravado.
      void result.then((ok) => {
        const shown = dataRef.current;
        if (!ok && shown) put({ ...shown, users: shown.users.map((u) => (u === next ? prev : u)) });
      });
      return result;
    },
    [put, write],
  );

  return { data, dataRef, loadError, saving: saving > 0, reload, commit, saveEvent, flushEvent, flushAll, saveMember };
}
