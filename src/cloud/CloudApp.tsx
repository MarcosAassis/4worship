import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import type { AppTab, EmailNotificationLog, Organization, Song, User, UserRole, WorshipEvent } from '../types';
import { AppShell } from '../components/AppShell';
import { AuthOnboarding, type RemoteAuth } from '../components/AuthOnboarding';
import { DashboardOverview } from '../components/DashboardOverview';
import { SchedulesView } from '../components/SchedulesView';
import { ScheduleDetailModal } from '../components/ScheduleDetailModal';
import { SongsRepertoireView } from '../components/SongsRepertoireView';
import { MusiciansView } from '../components/MusiciansView';
import { ResendNotificationsView } from '../components/ResendNotificationsView';
import { ResendEmailPreviewModal } from '../components/ResendEmailPreviewModal';
import { RsvpTokenPortal } from '../components/RsvpTokenPortal';
import { NewEventModal } from '../components/NewEventModal';
import { NewSongModal } from '../components/NewSongModal';
import { NewMusicianModal } from '../components/NewMusicianModal';
import { SettingsModal } from '../components/SettingsModal';
import { ResendEmailService } from '../services/resendService';
import { SessionStore } from '../services/sessionStore';
import { normalizeInviteCode } from '../services/inviteCode';
import { describePublishResult } from '../services/publishResult';
import { uuid } from '../services/ids';
import { AppTheme, applyTheme } from '../theme';
import * as api from './db';
import { planImport } from './importData';
import { ImportSection, type ImportResult } from './ImportSection';
import { errorMessage, linkError, onAuth, openedFromRecovery, supabase } from './supabase';
import { useOrgData } from './useOrgData';

const ORG_KEY = '4worship_org';
const CODE_KEY = '4worship_codigo';

// O código do convite precisa sobreviver à confirmação do e-mail.
const urlCode = normalizeInviteCode(new URLSearchParams(window.location.search).get('codigo') || '');
if (urlCode) localStorage.setItem(CODE_KEY, urlCode);

function forgetCode() {
  localStorage.removeItem(CODE_KEY);
  window.history.replaceState({}, '', window.location.pathname);
}

const Screen: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#0c1222] px-6 text-center text-sm text-white/80">
    {children}
  </div>
);

export default function CloudApp() {
  if (!supabase) {
    return (
      <Screen>
        <p>Configuração incompleta: falta VITE_SUPABASE_PUBLISHABLE_KEY.</p>
      </Screen>
    );
  }
  return <Cloud />;
}

function Cloud() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [recovering, setRecovering] = useState(openedFromRecovery);

  useEffect(
    () =>
      // Só atualiza estado: chamar o Supabase daqui de dentro trava o cliente.
      onAuth((event, next) => {
        if (event === 'PASSWORD_RECOVERY') setRecovering(true);
        if (event === 'SIGNED_OUT') setRecovering(false);
        setSession(next);
      }),
    [],
  );

  const userId = session?.user.id ?? null;
  const [memberships, setMemberships] = useState<api.Membership[] | null>(null);
  const [membershipError, setMembershipError] = useState<string | null>(null);
  const [orgId, setOrgId] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [chooserNotice, setChooserNotice] = useState<string | null>(null);

  const loadMemberships = useCallback(
    async (preferred?: string) => {
      if (!userId) return;
      try {
        const list = await api.loadMemberships(userId);
        const wanted = preferred ?? localStorage.getItem(ORG_KEY);
        const next = list.find((m) => m.organizationId === wanted) ?? (list.length === 1 ? list[0] : undefined);
        setMemberships(list);
        setOrgId(next?.organizationId ?? null);
        setMembershipError(null);
      } catch (error) {
        setMembershipError(errorMessage(error));
      }
    },
    [userId],
  );

  useEffect(() => {
    setMemberships(null);
    setOrgId(null);
    // Quem abriu um link de convite vai para a tela do código, mesmo já tendo ministério.
    setChoosing(Boolean(userId && localStorage.getItem(CODE_KEY)));
    setChooserNotice(null);
    void loadMemberships();
  }, [loadMemberships, userId]);

  useEffect(() => {
    if (orgId) localStorage.setItem(ORG_KEY, orgId);
  }, [orgId]);

  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef(0);
  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 5000);
  }, []);

  const store = useOrgData(userId ? orgId : null, showToast, useCallback(() => void loadMemberships(), [loadMemberships]));
  const { data } = store;

  const [currentTab, setCurrentTab] = useState<AppTab>('home');
  const [detailId, setDetailId] = useState<string | null>(null);
  const [preview, setPreview] = useState<WorshipEvent | null>(null);
  const [rsvp, setRsvp] = useState<{ eventId: string; token: string } | null>(null);
  const [isNewEventOpen, setIsNewEventOpen] = useState(false);
  const [isNewSongOpen, setIsNewSongOpen] = useState(false);
  const [editingSong, setEditingSong] = useState<Song | null>(null);
  const [isNewMusicianOpen, setIsNewMusicianOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [emailLogs, setEmailLogs] = useState<EmailNotificationLog[]>([]);
  const [theme, setTheme] = useState<AppTheme>(() => SessionStore.getTheme());

  useEffect(() => applyTheme(theme), [theme]);

  // Outra conta ou outro ministério: nada aberto do anterior fica na tela.
  useEffect(() => {
    setCurrentTab('home');
    setDetailId(null);
    setPreview(null);
    setRsvp(null);
    setEditingSong(null);
    setIsNewEventOpen(false);
    setIsNewSongOpen(false);
    setIsNewMusicianOpen(false);
    setIsSettingsOpen(false);
    setEmailLogs([]);
  }, [userId, orgId]);

  const songs = useMemo(() => data?.songs.filter((s) => !s.archivedAt) ?? [], [data]);

  const handleChangeTheme = (next: AppTheme) => {
    setTheme(next);
    SessionStore.setTheme(next);
  };

  const logout = async () => {
    await store.flushAll();
    // Só este aparelho: os outros continuam conectados.
    const { error } = await supabase!.auth.signOut({ scope: 'local' });
    if (error) {
      showToast(`Não foi possível sair. ${errorMessage(error)}`);
      return;
    }
    localStorage.removeItem(ORG_KEY);
    forgetCode();
  };

  const metadata = session?.user.user_metadata as { name?: string; phone?: string } | undefined;
  const onboardingUser = useMemo<User | null>(
    () =>
      session
        ? {
            id: session.user.id,
            name: metadata?.name || session.user.email || 'você',
            email: session.user.email ?? '',
            phone: metadata?.phone ?? '',
            role: 'MUSICIAN',
            organizationId: null,
            instruments: [],
            weeklyAvailability: [],
            blockedDates: [],
            createdAt: session.user.created_at,
          }
        : null,
    [session?.user.id],
  );

  const enterMinistry = async (id: string) => {
    forgetCode();
    setChoosing(false);
    setChooserNotice(null);
    await loadMemberships(id);
  };

  const remote: RemoteAuth = {
    recovering: recovering && Boolean(session),
    notice: chooserNotice ?? linkError,
    ministries: (memberships ?? []).map((m) => ({
      id: m.organizationId,
      name: m.organizationName,
      churchName: m.churchName,
    })),
    signIn: async (email, password) => {
      const { error } = await supabase!.auth.signInWithPassword({ email, password });
      if (!error) return null;
      return error.code === 'email_not_confirmed' ? 'confirm' : errorMessage(error);
    },
    signUp: async (name, email, password, phone) => {
      const { data: result, error } = await supabase!.auth.signUp({
        email,
        password,
        options: { data: { name, phone: phone || undefined }, emailRedirectTo: window.location.origin },
      });
      if (error) return errorMessage(error);
      return result.session ? null : 'confirm';
    },
    resendConfirmation: async (email) => {
      const { error } = await supabase!.auth.resend({
        type: 'signup',
        email,
        options: { emailRedirectTo: window.location.origin },
      });
      return error ? errorMessage(error) : null;
    },
    requestReset: async (email) => {
      const { error } = await supabase!.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin });
      return error ? errorMessage(error) : null;
    },
    setPassword: async (password) => {
      const { error } = await supabase!.auth.updateUser({ password });
      if (error) return errorMessage(error);
      setRecovering(false);
      showToast('Senha alterada.');
      return null;
    },
    createMinistry: async ({ logoUrl, ...input }) => {
      try {
        const id = await api.createOrganization({ ...input, phone: metadata?.phone });
        if (logoUrl) {
          await api
            .updateOrg({ id, ...input, logoUrl } as Organization)
            .catch(() => showToast('Ministério criado, mas a imagem não foi salva.'));
        }
        await enterMinistry(id);
        return null;
      } catch (error) {
        return errorMessage(error);
      }
    },
    joinMinistry: async (code) => {
      try {
        const result = await api.joinOrganization(code, metadata?.phone);
        if (!result.ok) {
          return result.error === 'too_many_attempts'
            ? 'Muitas tentativas erradas. Espere uma hora e tente de novo.'
            : 'Código inválido. Peça o código atualizado ao líder ou administrador.';
        }
        await enterMinistry(result.organization_id!);
        return null;
      } catch (error) {
        return errorMessage(error);
      }
    },
    selectMinistry: (id) => {
      forgetCode();
      setChooserNotice(null);
      setChoosing(false);
      setOrgId(id);
    },
    leaveMinistry: async (id) => {
      const name = memberships?.find((m) => m.organizationId === id)?.organizationName;
      if (!confirm(`Sair de ${name}? Você deixa de ver as escalas e precisará do código para voltar.`)) return;
      try {
        await api.leaveOrganization(id);
        setChooserNotice(null);
        if (id === orgId) {
          localStorage.removeItem(ORG_KEY);
          setOrgId(null);
        }
        setMemberships((list) => list?.filter((m) => m.organizationId !== id) ?? null);
      } catch (error) {
        setChooserNotice(errorMessage(error));
      }
    },
  };

  const toastView = toast && (
    <div
      role="status"
      className="animate-fade-in pointer-events-none fixed top-3 left-3 right-3 z-[60] flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/95 px-3.5 py-2.5 text-xs font-semibold text-white shadow-xl sm:top-auto sm:bottom-6 sm:left-auto sm:right-6 sm:max-w-sm"
    >
      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" />
      <span className="leading-snug">{toast}</span>
    </div>
  );

  const failure = (message: string, retry: () => void) => (
    <Screen>
      <p role="alert">{message}</p>
      <button onClick={retry} className="rounded-xl bg-indigo-500 px-4 py-2 font-bold text-white">
        Tentar de novo
      </button>
      <button onClick={logout} className="text-xs text-white/50">
        Sair da conta
      </button>
    </Screen>
  );

  if (session === undefined) return <Screen>Carregando…</Screen>;
  if (session && !recovering) {
    if (!memberships) {
      return membershipError ? failure(membershipError, () => void loadMemberships()) : <Screen>Carregando…</Screen>;
    }
  }

  const invitedCode = localStorage.getItem(CODE_KEY) ?? '';

  if (!session || recovering || !orgId || choosing) {
    return (
      <>
        {toastView}
        <AuthOnboarding
          key={recovering ? 'recovery' : (userId ?? 'visitor')}
          currentUser={onboardingUser}
          initialCode={invitedCode}
          onLogout={logout}
          remote={remote}
        />
      </>
    );
  }

  const me = data?.users.find((u) => u.id === memberships?.find((m) => m.organizationId === orgId)?.memberId);
  if (!data || !me || data.org.id !== orgId) {
    return store.loadError ? failure(store.loadError, () => void store.reload()) : <Screen>Carregando…</Screen>;
  }

  const { org, users, events } = data;
  const canManage = me.role !== 'MUSICIAN';
  const detail = events.find((e) => e.id === detailId) ?? null;
  const rsvpEvent = rsvp ? events.find((e) => e.id === rsvp.eventId) : undefined;
  const rsvpMember = rsvpEvent?.members.find((m) => m.token === rsvp?.token) ?? rsvpEvent?.members[0];
  const pendingCount = events.reduce((n, e) => n + e.members.filter((m) => m.status === 'PENDING').length, 0);

  const alertLeader = async (event: WorshipEvent, eventMemberId: string, reason?: string) => {
    const member = event.members.find((m) => m.id === eventMemberId);
    const leader = users.find((u) => u.id === event.leaderId);
    if (!member || !leader?.email) {
      showToast('Recusa registrada. Avise o líder.');
      return;
    }
    const subject = `Recusa na escala: ${member.user.name} (${member.instrument})`;
    const res = await ResendEmailService.sendEmail({
      to: leader.email,
      subject,
      html: ResendEmailService.generateSubstitutionAlertHtml({
        leaderName: leader.name,
        musicianName: member.user.name,
        instrument: member.instrument,
        event,
        declineReason: reason,
        appBaseUrl: window.location.origin,
      }),
    });
    setEmailLogs((prev) => [
      {
        id: uuid(),
        eventId: event.id,
        eventTitle: event.title,
        recipientEmail: leader.email,
        recipientName: `${leader.name} (Líder)`,
        type: 'SUBSTITUTION_ALERT',
        status: res.status,
        sentAt: new Date().toISOString(),
        resendId: res.messageId,
        subject,
        htmlPreview: `Voluntário recusou: "${reason || 'Sem justificativa'}"`,
      },
      ...prev,
    ]);
    showToast(
      res.status === 'SENT'
        ? 'Recusa registrada. O líder foi avisado por e-mail.'
        : 'Recusa registrada, mas nenhum e-mail saiu. Avise o líder por outro meio.',
    );
  };

  const respond = async (event: WorshipEvent, eventMemberId: string, status: 'CONFIRMED' | 'DECLINED', reason?: string) => {
    await store.flushEvent(event.id);
    const ok = await store.commit(() => api.respond(eventMemberId, status, reason));
    if (!ok) return false;
    if (status === 'DECLINED') await alertLeader(event, eventMemberId, reason);
    else showToast('Presença confirmada.');
    return true;
  };

  const publish = async (event: WorshipEvent) => {
    if (!canManage) return;
    await store.flushEvent(event.id);
    const current = store.dataRef.current?.events.find((e) => e.id === event.id);
    if (!current) return;
    const published: WorshipEvent = { ...current, status: 'PUBLISHED' };
    store.saveEvent(published);
    if (!(await store.flushEvent(event.id))) return;

    const logs: EmailNotificationLog[] = [];
    const sent = new Set<string>();
    for (const member of published.members) {
      const subject = `Nova escala: ${published.title} (${published.date})`;
      const res = member.user.email
        ? await ResendEmailService.sendEmail({
            to: member.user.email,
            subject,
            html: ResendEmailService.generateScheduleInviteHtml({
              musicianName: member.user.name,
              instrument: member.instrument,
              event: published,
              token: member.token,
              organizationName: org.name,
              churchName: org.churchName,
              appBaseUrl: window.location.origin,
            }),
          })
        : { status: 'FAILED' as const, messageId: undefined };
      if (res.status === 'SENT') sent.add(member.id);
      logs.push({
        id: uuid(),
        eventId: published.id,
        eventTitle: published.title,
        recipientEmail: member.user.email,
        recipientName: member.user.name,
        type: 'SCHEDULE_INVITE',
        status: res.status,
        sentAt: new Date().toISOString(),
        resendId: res.messageId,
        subject,
        htmlPreview: 'Convite com setlist e confirmação.',
      });
    }
    const latest = store.dataRef.current?.events.find((e) => e.id === event.id);
    if (sent.size && latest) {
      const notifiedAt = new Date().toISOString();
      store.saveEvent({ ...latest, members: latest.members.map((m) => (sent.has(m.id) ? { ...m, notifiedAt } : m)) });
    }
    setEmailLogs((prev) => [...logs, ...prev]);
    showToast(describePublishResult(logs.map((l) => l.status)));
  };

  const addSong = async (song: Song) => {
    const ok = await store.commit(() => api.insertSong(song));
    if (ok) showToast(`"${song.title}" adicionada ao repertório.`);
    return ok;
  };

  const importFile = async (file: File): Promise<ImportResult | null> => {
    const result: ImportResult = { songs: 0, events: 0, skipped: [] };
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error('O arquivo passa de 5 MB.');
      const content: unknown = JSON.parse(await file.text());
      await store.flushAll();
      // Compara com o que está gravado agora, não com o que a tela carregou antes.
      const fresh = await api.loadOrg(org.id);
      if (!fresh) throw new Error('Ministério não encontrado.');
      const plan = planImport(content, { organizationId: org.id, ...fresh }, uuid);
      result.skipped = plan.skipped;
      if (!plan.songs.length && !plan.events.length) return result;
      if (!confirm(`Importar ${plan.songs.length} músicas e ${plan.events.length} escalas para ${org.name}?`)) return null;
      // Um item recusado é anotado e não impede os outros.
      await store.commit(async () => {
        const refused = new Set<string>();
        for (const song of plan.songs) {
          try {
            await api.insertSong(song);
            result.songs += 1;
          } catch (error) {
            refused.add(song.id);
            result.skipped.push(`Música "${song.title}": ${errorMessage(error)}`);
          }
        }
        for (const event of plan.events) {
          const label = `Escala "${event.title}" (${event.date})`;
          const setlist = event.setlist.filter((item) => !refused.has(item.songId));
          if (setlist.length < event.setlist.length) {
            result.skipped.push(`${label}: entrou sem as músicas recusadas.`);
          }
          try {
            await api.insertEvent({ ...event, setlist });
            result.events += 1;
          } catch (error) {
            result.skipped.push(`${label}: ${errorMessage(error)}`);
          }
        }
      });
    } catch (error) {
      result.error =
        error instanceof SyntaxError
          ? 'O arquivo não é um JSON válido.'
          : error instanceof Error && !('code' in error)
            ? error.message
            : errorMessage(error);
    }
    return result;
  };

  return (
    <div className="min-h-screen selection:bg-indigo-500 selection:text-white">
      {toastView}
      {store.saving && (
        <p className="pointer-events-none fixed bottom-20 left-3 z-[60] rounded-lg bg-slate-900/90 px-2.5 py-1.5 text-[11px] font-semibold text-white md:bottom-3">
          Salvando…
        </p>
      )}

      <AppShell
        currentTab={currentTab}
        setCurrentTab={setCurrentTab}
        activeOrg={org}
        currentUser={me}
        theme={theme}
        onToggleTheme={() => handleChangeTheme(theme === 'dark' ? 'light' : 'dark')}
        onOpenSettings={() => setIsSettingsOpen(true)}
        onLeaveMinistry={() => setChoosing(true)}
        onLogout={logout}
        pendingCount={pendingCount}
      >
        {currentTab === 'home' && (
          <DashboardOverview
            events={events}
            songs={songs}
            musicians={users}
            activeOrg={org}
            currentUserName={me.name}
            currentUser={me}
            canManage={canManage}
            onOpenNewEvent={() => setIsNewEventOpen(true)}
            onOpenNewSong={() => setIsNewSongOpen(true)}
            onOpenSettings={() => setIsSettingsOpen(true)}
            onSelectEvent={(evt) => setDetailId(evt.id)}
            onNavigateToTab={setCurrentTab}
            onUpdateMusician={store.saveMember}
          />
        )}

        {currentTab === 'schedules' && (
          <SchedulesView
            events={events}
            readOnly={!canManage}
            onSelectEvent={(evt) => setDetailId(evt.id)}
            onOpenNewEvent={() => setIsNewEventOpen(true)}
            onPublishAndSendEmails={publish}
            onPreviewEmail={setPreview}
            onDeleteEvent={(id) => {
              if (!confirm('Deseja realmente excluir esta escala?')) return;
              void store.flushEvent(id).then(async () => {
                if (await store.commit(() => api.deleteEvent(id))) showToast('Escala removida.');
              });
            }}
          />
        )}

        {currentTab === 'songs' && (
          <SongsRepertoireView
            songs={songs}
            organizationId={org.id}
            canManage={canManage}
            readOnly={!canManage}
            onOpenNewSong={() => setIsNewSongOpen(true)}
            onEditSong={setEditingSong}
            onSaveSong={addSong}
            onDeleteSong={async (id) => {
              if (!confirm('Deseja excluir esta música do repertório?')) return false;
              const ok = await store.commit(() => api.archiveSong(id));
              if (ok) showToast('Música removida. Ela continua nas escalas em que já estava.');
              return ok;
            }}
          />
        )}

        {currentTab === 'musicians' && (
          <MusiciansView
            musicians={users}
            events={events}
            activeOrg={org}
            canManage={canManage}
            currentUserId={me.id}
            onOpenNewMusician={() => setIsNewMusicianOpen(true)}
            onUpdateMusician={store.saveMember}
            canEditMember={(m) => me.role === 'ADMIN' || m.id === me.id || m.role === 'MUSICIAN'}
            onChangeRole={
              me.role === 'ADMIN'
                ? async (member, role: UserRole) => {
                    if (member.id === me.id && !confirm('Mudar o seu próprio papel? Você pode perder o acesso de administrador.')) return;
                    if (await store.commit(() => api.setRole(member.id, role))) {
                      showToast('Papel alterado.');
                      await loadMemberships(org.id);
                    }
                  }
                : undefined
            }
            onDeleteMusician={async (id) => {
              if (!confirm('Remover este voluntário? Ele sai das escalas. Depois, gere um novo código para que não volte.')) return;
              if (await store.commit(() => api.deleteMember(id))) showToast('Voluntário removido.');
              else if (users.find((u) => u.id === id)?.role === 'ADMIN') {
                showToast('Administrador não removido. Mude antes o “Papel no app” dessa pessoa e tente de novo.');
              }
            }}
            onRegenerateInvite={regenerate}
          />
        )}

        {currentTab === 'notifications' && canManage && (
          <ResendNotificationsView
            logs={emailLogs}
            events={events}
            activeOrg={org}
            onOpenSettings={() => setIsSettingsOpen(true)}
            onPreviewEmail={setPreview}
          />
        )}
      </AppShell>

      {detail && (
        <ScheduleDetailModal
          key={detail.id}
          event={detail}
          allEvents={events}
          allUsers={users}
          allSongs={songs}
          readOnly={!canManage}
          currentUserId={me.id}
          onRespond={(memberId, status, reason) => void respond(detail, memberId, status, reason)}
          onClose={() => {
            setDetailId(null);
            void store.flushEvent(detail.id);
          }}
          onSaveEvent={store.saveEvent}
          onPublishAndSendEmails={publish}
          onPreviewEmail={setPreview}
          onSimulateRsvp={(evt, token) => setRsvp({ eventId: evt.id, token })}
        />
      )}

      {preview && <ResendEmailPreviewModal event={preview} activeOrg={org} onClose={() => setPreview(null)} />}

      {rsvpEvent && rsvpMember && canManage && (
        <RsvpTokenPortal
          event={rsvpEvent}
          member={rsvpMember}
          activeOrg={org}
          allMembers={rsvpEvent.members}
          onClose={() => setRsvp(null)}
          onSwitchMember={(token) => setRsvp({ eventId: rsvpEvent.id, token })}
          onUpdateStatus={async (_eventId, memberId, status, reason) => {
            // O líder responde em nome de outra pessoa: grava como edição da escala.
            store.saveEvent({
              ...rsvpEvent,
              members: rsvpEvent.members.map((m) =>
                m.id === memberId
                  ? { ...m, status, declineReason: reason, respondedAt: new Date().toISOString() }
                  : m,
              ),
            });
            const ok = await store.flushEvent(rsvpEvent.id);
            if (ok) showToast(status === 'DECLINED' ? 'Recusa registrada.' : 'Presença confirmada.');
            return ok;
          }}
        />
      )}

      {isNewEventOpen && (
        <NewEventModal
          onClose={() => setIsNewEventOpen(false)}
          onSave={async (event) => {
            const ok = await store.commit(() => api.insertEvent(event));
            if (ok) showToast(`Escala "${event.title}" criada.`);
            return ok;
          }}
          currentUser={me}
          allUsers={users}
          organizationId={org.id}
        />
      )}

      {isNewSongOpen && (
        <NewSongModal onClose={() => setIsNewSongOpen(false)} onSave={addSong} organizationId={org.id} />
      )}

      {editingSong && canManage && (
        <NewSongModal
          song={editingSong}
          onClose={() => setEditingSong(null)}
          onSave={async (song) => {
            const ok = await store.commit(() => api.updateSong(song));
            if (ok) showToast(`"${song.title}" atualizada.`);
            return ok;
          }}
          organizationId={org.id}
        />
      )}

      {isNewMusicianOpen && (
        <NewMusicianModal
          musicianOnly
          onClose={() => setIsNewMusicianOpen(false)}
          onSave={async (user) => {
            const ok = await store.commit(() => api.insertMember(user));
            if (ok) showToast(`${user.name} cadastrado na equipe.`);
            return ok;
          }}
          organizationId={org.id}
        />
      )}

      {isSettingsOpen && (
        <SettingsModal
          onClose={() => setIsSettingsOpen(false)}
          activeOrg={org}
          canManageInvite={canManage}
          theme={theme}
          onChangeTheme={handleChangeTheme}
          onUpdateOrg={(updated) => store.commit(() => api.updateOrg(updated))}
          onRegenerateInvite={regenerate}
          onLeaveMinistry={() => setChoosing(true)}
          onLogout={logout}
        >
          {canManage && <ImportSection onImport={importFile} />}
        </SettingsModal>
      )}
    </div>
  );

  async function regenerate() {
    if (!confirm('O código atual deixa de funcionar. Gerar um novo?')) return;
    if (await store.commit(() => api.regenerateCode(orgId!))) showToast('Novo código gerado. Envie para a equipe.');
  }
}
