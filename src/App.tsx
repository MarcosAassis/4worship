/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import {
  INITIAL_ORGANIZATIONS,
  INITIAL_USERS,
  INITIAL_SONGS,
  INITIAL_EVENTS,
  INITIAL_EMAIL_LOGS,
} from './data/mockData';
import {
  Organization,
  User,
  Song,
  WorshipEvent,
  EmailNotificationLog,
  AttendanceStatus,
  AppTab,
  Notice,
} from './types';
import { AppShell } from './components/AppShell';
import { DashboardOverview } from './components/DashboardOverview';
import { SchedulesView } from './components/SchedulesView';
import { ScheduleDetailModal } from './components/ScheduleDetailModal';
import { SongsRepertoireView } from './components/SongsRepertoireView';
import { MusiciansView } from './components/MusiciansView';
import { ResendNotificationsView } from './components/ResendNotificationsView';
import { ResendEmailPreviewModal } from './components/ResendEmailPreviewModal';
import { RsvpTokenPortal } from './components/RsvpTokenPortal';
import { NewEventModal } from './components/NewEventModal';
import { NewSongModal } from './components/NewSongModal';
import { NewMusicianModal } from './components/NewMusicianModal';
import { SettingsModal } from './components/SettingsModal';
import { AuthOnboarding } from './components/AuthOnboarding';
import { Group, type GroupData } from './components/group';
import { AutoScheduleModal } from './components/AutoScheduleModal';
import { FunctionChanges } from './components/FunctionChanges';
import { ResendEmailService } from './services/resendService';
import { SessionStore } from './services/sessionStore';
import { loadDataFile, saveDataFile } from './services/dataFile';
import { generateInviteCode } from './services/inviteCode';
import { applySongToEvents, todayIso } from './services/songUpdates';
import { canSuggestFor } from './services/autoSchedule';
import { hasStarted } from './services/dates';
import { FunctionOptions, MinistryKind } from './components/functionOptions';
import { functionsOf, hasRepertoire, ministryType, say, typeChangeWarnings, typeInfo } from './services/ministry';
import { describePublishResult } from './services/publishResult';
import { AppTheme, applyTheme } from './theme';

const NOTICES_KEY = '4worship_avisos';
type LocalNotice = Notice & { organizationId: string };

function loadNotices(): LocalNotice[] {
  try {
    return JSON.parse(localStorage.getItem(NOTICES_KEY) ?? '[]') as LocalNotice[];
  } catch {
    return [];
  }
}

const dataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

export default function App() {
  const persisted = SessionStore.load();
  const [organizations, setOrganizations] = useState<Organization[]>(
    () => SessionStore.mergeOrganizations(INITIAL_ORGANIZATIONS)
  );
  const [users, setUsers] = useState<User[]>(() => SessionStore.mergeUsers(INITIAL_USERS));

  const restoredUser = persisted.sessionUserId
    ? SessionStore.mergeUsers(INITIAL_USERS).find((u) => u.id === persisted.sessionUserId) ?? null
    : null;
  const restoredOrg = restoredUser?.organizationId
    ? SessionStore.mergeOrganizations(INITIAL_ORGANIZATIONS).find((o) => o.id === restoredUser.organizationId) ?? null
    : null;

  const [activeOrg, setActiveOrg] = useState<Organization | null>(restoredOrg);
  const [currentUser, setCurrentUser] = useState<User | null>(restoredUser);

  const [songs, setSongs] = useState<Song[]>(INITIAL_SONGS);
  const [events, setEvents] = useState<WorshipEvent[]>(INITIAL_EVENTS);
  const [emailLogs, setEmailLogs] = useState<EmailNotificationLog[]>(INITIAL_EMAIL_LOGS);

  const [currentTab, setCurrentTab] = useState<AppTab>('home');
  const [notices, setNotices] = useState(loadNotices);

  const [selectedDetailEvent, setSelectedDetailEvent] = useState<WorshipEvent | null>(null);
  const [previewEmailEvent, setPreviewEmailEvent] = useState<WorshipEvent | null>(null);
  const [simulatedRsvp, setSimulatedRsvp] = useState<{ event: WorshipEvent; token: string } | null>(null);

  const [isNewEventOpen, setIsNewEventOpen] = useState(false);
  const [isNewSongOpen, setIsNewSongOpen] = useState(false);
  const [editingSong, setEditingSong] = useState<Song | null>(null);
  const [isNewMusicianOpen, setIsNewMusicianOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [openOwn, setOpenOwn] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const [theme, setTheme] = useState<AppTheme>(() => SessionStore.getTheme());

  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  // Repertório e escalas vêm do arquivo JSON quando o servidor local o oferece.
  const [dataSource, setDataSource] = useState<'loading' | 'file' | 'memory'>('loading');

  useEffect(() => {
    loadDataFile().then((data) => {
      if (data) {
        setSongs(data.songs);
        setEvents(data.events);
      }
      setDataSource(data ? 'file' : 'memory');
    });
  }, []);

  useEffect(() => {
    if (dataSource !== 'file') return;
    saveDataFile('songs', songs).then((ok) => !ok && showToast('Não foi possível salvar o repertório.'));
  }, [dataSource, songs]);

  useEffect(() => {
    if (dataSource !== 'file') return;
    saveDataFile('events', events).then((ok) => !ok && showToast('Não foi possível salvar as escalas.'));
  }, [dataSource, events]);

  const handleChangeTheme = (next: AppTheme) => {
    setTheme(next);
    SessionStore.setTheme(next);
    applyTheme(next);
  };

  const handleUpdateOrg = (updated: Organization) => {
    setActiveOrg(updated);
    setOrganizations((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
    SessionStore.saveOrganization(updated);
  };

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  const urlCode = new URLSearchParams(window.location.search).get('codigo') || '';

  const canManage = currentUser?.role === 'ADMIN' || currentUser?.role === 'TEAM_LEADER';

  const handleLogin = (user: User) => {
    setUsers((prev) => (prev.some((u) => u.id === user.id) ? prev.map((u) => (u.id === user.id ? user : u)) : [...prev, user]));
    setCurrentUser(user);
    SessionStore.setSessionUserId(user.id);
    if (user.organizationId) {
      const org = organizations.find((o) => o.id === user.organizationId) ?? null;
      setActiveOrg(org);
    } else {
      setActiveOrg(null);
    }
    showToast(`Olá, ${user.name.replace(' (Você)', '').split(' ')[0]}.`);
  };

  const handleCreateMinistry = (org: Organization, owner: User) => {
    setOrganizations((prev) => [...prev, org]);
    SessionStore.saveOrganization(org);
    setUsers((prev) => prev.map((u) => (u.id === owner.id ? owner : u)));
    setCurrentUser(owner);
    setActiveOrg(org);
    SessionStore.saveUser(owner, { setSession: true });
    setCurrentTab('home');
    showToast(`${org.name} criado. Compartilhe o código com a equipe.`);
    window.history.replaceState({}, '', window.location.pathname);
  };

  const handleJoinMinistry = (org: Organization, member: User) => {
    setUsers((prev) => prev.map((u) => (u.id === member.id ? member : u)));
    setCurrentUser(member);
    setActiveOrg(org);
    SessionStore.saveUser(member, { setSession: true });
    setCurrentTab('home');
    setIsSettingsOpen(false);
    showToast(`Você entrou em ${org.name}.`);
    window.history.replaceState({}, '', window.location.pathname);
  };

  const handleLeaveMinistry = () => {
    if (!currentUser) return;
    const updated: User = { ...currentUser, organizationId: null };
    setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
    setCurrentUser(updated);
    setActiveOrg(null);
    SessionStore.saveUser(updated, { setSession: true });
    setIsSettingsOpen(false);
    setCurrentTab('home');
    showToast(say(type, 'Você saiu do ministério.'));
  };

  const handleLogout = () => {
    SessionStore.clearSession();
    setCurrentUser(null);
    setActiveOrg(null);
    setIsSettingsOpen(false);
    setCurrentTab('home');
  };

  const handleRegenerateInvite = () => {
    if (!activeOrg || !canManage) return;
    if (!confirm('O código atual deixa de funcionar. Gerar um novo?')) return;
    const nextCode = generateInviteCode();
    const updatedAt = new Date().toISOString();
    const updated = { ...activeOrg, inviteCode: nextCode, inviteCodeUpdatedAt: updatedAt };
    setActiveOrg(updated);
    setOrganizations((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
    SessionStore.saveOrgCode(updated.id, nextCode, updatedAt);
    showToast('Novo código gerado. Envie para a equipe.');
  };

  const handleSaveEvent = (updatedEvent: WorshipEvent) => {
    setEvents((prev) => prev.map((e) => (e.id === updatedEvent.id ? updatedEvent : e)));
    if (selectedDetailEvent?.id === updatedEvent.id) {
      setSelectedDetailEvent(updatedEvent);
    }
  };

  const handleCreateEvent = (newEvent: WorshipEvent) => {
    setEvents((prev) => [newEvent, ...prev]);
    showToast(`Escala "${newEvent.title}" criada.`);
  };

  const handleDeleteEvent = (eventId: string) => {
    if (confirm('Deseja realmente excluir esta escala?')) {
      setEvents((prev) => prev.filter((e) => e.id !== eventId));
      showToast('Escala removida.');
    }
  };

  const handlePublishAndSendEmails = async (event: WorshipEvent) => {
    const publishedEvent: WorshipEvent = { ...event, status: 'PUBLISHED' };

    handleSaveEvent(publishedEvent);

    const newLogs: EmailNotificationLog[] = [];
    const sentMemberIds = new Set<string>();

    for (const member of event.members) {
      const html = ResendEmailService.generateScheduleInviteHtml({
        musicianName: member.user.name,
        instrument: member.instrument,
        event: publishedEvent,
        token: member.token,
        organizationName: activeOrg.name,
        churchName: activeOrg.churchName,
        appBaseUrl: window.location.origin,
        ministryType: type,
      });

      const res = await ResendEmailService.sendEmail({
        to: member.user.email,
        subject: `Nova escala: ${publishedEvent.title} (${publishedEvent.date})`,
        html: html,
      });

      if (res.status === 'SENT') sentMemberIds.add(member.id);

      newLogs.push({
        id: `log_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        eventId: publishedEvent.id,
        eventTitle: publishedEvent.title,
        recipientEmail: member.user.email,
        recipientName: member.user.name,
        type: 'SCHEDULE_INVITE',
        status: res.status,
        sentAt: new Date().toISOString(),
        resendId: res.messageId,
        subject: `Nova escala: ${publishedEvent.title} (${publishedEvent.date})`,
        htmlPreview: 'Convite com setlist e confirmação.',
      });
    }

    // Marca como avisado só quem recebeu e-mail, sem desfazer edições feitas durante o envio.
    const notifiedAt = new Date().toISOString();
    const markNotified = (target: WorshipEvent): WorshipEvent => ({
      ...target,
      members: target.members.map((m) => (sentMemberIds.has(m.id) ? { ...m, notifiedAt } : m)),
    });
    setEvents((prev) => prev.map((e) => (e.id === event.id ? markNotified(e) : e)));
    setSelectedDetailEvent((prev) => (prev?.id === event.id ? markNotified(prev) : prev));

    setEmailLogs((prev) => [...newLogs, ...prev]);
    showToast(describePublishResult(newLogs.map((log) => log.status)));
  };

  const handleUpdateRsvpStatus = async (
    eventId: string,
    memberId: string,
    status: AttendanceStatus,
    reason?: string
  ) => {
    const targetEvent = events.find((e) => e.id === eventId);
    if (!targetEvent) return;

    const targetMember = targetEvent.members.find((m) => m.id === memberId);
    if (!targetMember) return;

    const updatedMembers = targetEvent.members.map((m) => {
      if (m.id === memberId) {
        return {
          ...m,
          status,
          declineReason: reason || m.declineReason,
          respondedAt: new Date().toISOString(),
          previousInstrument: undefined,
        };
      }
      return m;
    });

    const updatedEvent: WorshipEvent = {
      ...targetEvent,
      members: updatedMembers,
    };

    handleSaveEvent(updatedEvent);

    if (status === 'DECLINED') {
      const leader = users.find((u) => u.id === targetEvent.leaderId) || users[0];
      const alertHtml = ResendEmailService.generateSubstitutionAlertHtml({
        leaderName: leader.name,
        musicianName: targetMember.user.name,
        instrument: targetMember.instrument,
        event: targetEvent,
        declineReason: reason,
        appBaseUrl: window.location.origin,
        ministryType: type,
      });

      const res = await ResendEmailService.sendEmail({
        to: leader.email,
        subject: `Recusa na escala: ${targetMember.user.name} (${targetMember.instrument})`,
        html: alertHtml,
      });

      const newAlertLog: EmailNotificationLog = {
        id: `log_alert_${Date.now()}`,
        eventId: targetEvent.id,
        eventTitle: targetEvent.title,
        recipientEmail: leader.email,
        recipientName: `${leader.name} (Líder)`,
        type: 'SUBSTITUTION_ALERT',
        status: res.status,
        sentAt: new Date().toISOString(),
        resendId: res.messageId,
        subject: `Recusa na escala: ${targetMember.user.name} (${targetMember.instrument})`,
        htmlPreview: `Membro recusou: "${reason || 'Sem justificativa'}"`,
      };

      setEmailLogs((prev) => [newAlertLog, ...prev]);
      showToast(
        res.status === 'SENT'
          ? 'Recusa registrada. O líder foi avisado por e-mail.'
          : 'Recusa registrada, mas nenhum e-mail saiu. Avise o líder por outro meio.'
      );
    } else {
      showToast('Presença confirmada.');
    }
  };

  const handleSaveSong = (newSong: Song) => {
    setSongs((prev) => [newSong, ...prev]);
    showToast(`"${newSong.title}" adicionada ao repertório.`);
  };

  const handleUpdateSong = (updated: Song) => {
    if (!canManage) return;
    setSongs((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
    setEvents((prev) => applySongToEvents(prev, updated, todayIso()));
    showToast(`"${updated.title}" atualizada.`);
  };

  const handleDeleteSong = (id: string): boolean => {
    if (!canManage || !confirm('Deseja excluir esta música do repertório?')) return false;
    setSongs((prev) => prev.filter((s) => s.id !== id));
    showToast('Música removida.');
    return true;
  };

  const handleSaveMusician = (newMusician: User) => {
    setUsers((prev) => [newMusician, ...prev]);
    SessionStore.saveUser(newMusician);
    showToast(`${newMusician.name} cadastrado na equipe.`);
  };

  const handleUpdateMusician = (updated: User) => {
    setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
    SessionStore.saveUser(updated);
    if (currentUser?.id === updated.id) {
      setCurrentUser(updated);
    }
  };

  const handleDeleteMusician = (id: string) => {
    if (confirm('Deseja remover este membro?')) {
      setUsers((prev) => prev.filter((u) => u.id !== id));
      showToast('Membro removido.');
    }
  };

  const handleOpenRsvp = (event?: WorshipEvent, token?: string) => {
    const targetEvent = event || events[0];
    const targetToken = token || targetEvent.members[0]?.token || '';
    setSimulatedRsvp({ event: targetEvent, token: targetToken });
  };

  const orgUsers = activeOrg ? users.filter((u) => u.organizationId === activeOrg.id) : users;
  const orgEvents = activeOrg ? events.filter((e) => e.organizationId === activeOrg.id) : events;
  const orgSongs = activeOrg ? songs.filter((s) => s.organizationId === activeOrg.id) : songs;
  const type = ministryType(activeOrg?.type);
  // O tipo pode mudar com o Repertório aberto (aqui ou por outro administrador): volta ao início.
  const tab: AppTab = currentTab === 'songs' && !hasRepertoire(type) ? 'home' : currentTab;

  // Não mostra o histórico de escalas de outro ministério (inclusive o de demonstração).
  const otherOrgEventIds = new Set(events.filter((e) => e.organizationId !== activeOrg?.id).map((e) => e.id));
  const orgEmailLogs = emailLogs.filter((log) => !otherOrgEventIds.has(log.eventId));

  const pendingCount = orgEvents.reduce(
    (acc, evt) => acc + evt.members.filter((m) => m.status === 'PENDING').length,
    0
  );

  // No modo local, o horário do culto é o do aparelho.
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const upcomingDrafts = orgEvents.filter((e) => canSuggestFor(e, timeZone));

  const handleChangeType = (next: typeof type) => {
    if (!activeOrg || currentUser?.role !== 'ADMIN' || next === type) return;
    const warnings = typeChangeWarnings(next, orgUsers, orgEvents, orgSongs.length);
    if (!confirm([`Mudar o tipo para ${typeInfo(next).label}? Nada é apagado.`, ...warnings].join('\n'))) return;
    handleUpdateOrg({ ...activeOrg, type: next });
  };

  if (dataSource === 'loading') return null;

  if (!currentUser || !activeOrg) {
    return (
      <>
        {toastMessage && (
          <div className="animate-fade-in pointer-events-none fixed top-3 left-3 right-3 z-[60] sm:top-auto sm:bottom-6 flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/95 px-3.5 py-2.5 text-xs font-semibold text-white shadow-xl sm:left-auto sm:right-6 sm:max-w-sm">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" />
            <span className="leading-snug">{toastMessage}</span>
          </div>
        )}
        <AuthOnboarding
          currentUser={currentUser}
          users={users}
          organizations={organizations}
          initialCode={urlCode}
          onLogin={handleLogin}
          onCreateMinistry={handleCreateMinistry}
          onJoinMinistry={handleJoinMinistry}
          onLogout={handleLogout}
        />
      </>
    );
  }

  const saveNotices = (next: LocalNotice[]) => {
    localStorage.setItem(NOTICES_KEY, JSON.stringify(next));
    setNotices(next);
    return true;
  };
  const group: GroupData = {
    me: currentUser,
    team: orgUsers,
    today: todayIso(),
    canManage,
    isAdmin: currentUser.role === 'ADMIN',
    extras: true,
    notices: notices.filter((n) => n.organizationId === activeOrg.id),
    publishNotice: async (body) =>
      saveNotices([
        { id: `aviso_${Date.now()}`, organizationId: activeOrg.id, body, authorId: currentUser.id, createdAt: new Date().toISOString() },
        ...notices,
      ]),
    deleteNotice: async (id) => saveNotices(notices.filter((n) => n.id !== id)),
    saveBirthday: async (user, value) => {
      handleUpdateMusician({ ...user, birthday: value ?? undefined });
      return true;
    },
    savePhoto: async (user, photo) => {
      handleUpdateMusician({ ...user, photoUrl: photo ? await dataUrl(photo) : undefined });
      return true;
    },
    updateMember: handleUpdateMusician,
  };

  return (
    <Group.Provider value={group}>
    <MinistryKind.Provider value={type}>
    <FunctionOptions.Provider value={functionsOf(type)}>
    <div className="min-h-screen selection:bg-indigo-500 selection:text-white">
      {toastMessage && (
        <div className="animate-fade-in pointer-events-none fixed top-3 left-3 right-3 z-[60] sm:top-auto flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/95 px-3.5 py-2.5 text-xs font-semibold text-white shadow-xl backdrop-blur-xs sm:bottom-6 sm:left-auto sm:right-6 sm:max-w-sm">
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" />
          <span className="leading-snug">{toastMessage}</span>
        </div>
      )}

      <AppShell
        currentTab={tab}
        setCurrentTab={setCurrentTab}
        activeOrg={activeOrg}
        currentUser={currentUser}
        theme={theme}
        onToggleTheme={() => handleChangeTheme(theme === 'dark' ? 'light' : 'dark')}
        onOpenSettings={() => setIsSettingsOpen(true)}
        onOpenProfile={() => {
          setCurrentTab('musicians');
          setOpenOwn(true);
        }}
        onLeaveMinistry={handleLeaveMinistry}
        onLogout={handleLogout}
        pendingCount={pendingCount}
      >
        {tab === 'home' && (
          <DashboardOverview
            extra={
              <FunctionChanges events={orgEvents} userId={currentUser.id} today={todayIso()} onOpen={setSelectedDetailEvent} />
            }
            events={orgEvents}
            songs={orgSongs}
            musicians={orgUsers}
            activeOrg={activeOrg}
            currentUserName={currentUser.name}
            currentUser={currentUser}
            canManage={canManage}
            onOpenNewEvent={() => setIsNewEventOpen(true)}
            onOpenNewSong={() => setIsNewSongOpen(true)}
            onOpenSettings={() => setIsSettingsOpen(true)}
            onSelectEvent={(evt) => setSelectedDetailEvent(evt)}
            onNavigateToTab={setCurrentTab}
            onUpdateMusician={handleUpdateMusician}
          />
        )}

        {tab === 'schedules' && (
          <SchedulesView
            events={orgEvents}
            readOnly={!canManage}
            onSelectEvent={(evt) => setSelectedDetailEvent(evt)}
            onOpenNewEvent={() => setIsNewEventOpen(true)}
            onPublishAndSendEmails={handlePublishAndSendEmails}
            onPreviewEmail={(evt) => setPreviewEmailEvent(evt)}
            onDeleteEvent={handleDeleteEvent}
            onSuggest={canManage && upcomingDrafts.length ? () => setSuggesting(true) : undefined}
          />
        )}

        {tab === 'songs' && (
          <SongsRepertoireView
            songs={orgSongs}
            organizationId={activeOrg.id}
            canManage={canManage}
            readOnly={!canManage}
            onOpenNewSong={() => setIsNewSongOpen(true)}
            onEditSong={setEditingSong}
            onSaveSong={handleSaveSong}
            onDeleteSong={handleDeleteSong}
          />
        )}

        {tab === 'musicians' && (
          <MusiciansView
            musicians={orgUsers}
            events={orgEvents}
            activeOrg={activeOrg}
            canManage={canManage}
            currentUserId={currentUser.id}
            onOpenNewMusician={() => setIsNewMusicianOpen(true)}
            onDeleteMusician={handleDeleteMusician}
            onUpdateMusician={handleUpdateMusician}
            onRegenerateInvite={handleRegenerateInvite}
            onOpenSettings={() => setIsSettingsOpen(true)}
            onNavigate={setCurrentTab}
            openOwn={openOwn}
            onOwnOpened={() => setOpenOwn(false)}
          />
        )}

        {tab === 'notifications' && canManage && (
          <ResendNotificationsView
            logs={orgEmailLogs}
            events={orgEvents}
            activeOrg={activeOrg}
            onOpenSettings={() => setIsSettingsOpen(true)}
            onPreviewEmail={(evt) => setPreviewEmailEvent(evt)}
          />
        )}
      </AppShell>

      {selectedDetailEvent && (
        <ScheduleDetailModal
          event={selectedDetailEvent}
          allEvents={orgEvents}
          allUsers={orgUsers}
          allSongs={orgSongs}
          onClose={() => setSelectedDetailEvent(null)}
          onSaveEvent={handleSaveEvent}
          onPublishAndSendEmails={handlePublishAndSendEmails}
          onPreviewEmail={(evt) => setPreviewEmailEvent(evt)}
          onSimulateRsvp={(evt, token) => handleOpenRsvp(evt, token)}
          readOnly={!canManage}
          currentUserId={currentUser.id}
          onRespond={(memberId, status, reason) =>
            void handleUpdateRsvpStatus(selectedDetailEvent.id, memberId, status, reason)
          }
          started={hasStarted(selectedDetailEvent, timeZone)}
          timeZone={timeZone}
        />
      )}

      {suggesting && canManage && (
        <AutoScheduleModal
          targets={upcomingDrafts}
          events={orgEvents}
          users={orgUsers}
          timeZone={timeZone}
          onApply={(updated) => {
            updated.forEach(handleSaveEvent);
            if (updated.length) showToast('Equipe sugerida aplicada ao rascunho.');
          }}
          onClose={() => setSuggesting(false)}
        />
      )}

      {previewEmailEvent && (
        <ResendEmailPreviewModal
          event={previewEmailEvent}
          activeOrg={activeOrg}
          onClose={() => setPreviewEmailEvent(null)}
        />
      )}

      {simulatedRsvp && (
        <RsvpTokenPortal
          event={simulatedRsvp.event}
          member={
            simulatedRsvp.event.members.find((m) => m.token === simulatedRsvp.token) ||
            simulatedRsvp.event.members[0]
          }
          activeOrg={activeOrg}
          allMembers={simulatedRsvp.event.members}
          onUpdateStatus={handleUpdateRsvpStatus}
          onClose={() => setSimulatedRsvp(null)}
          onSwitchMember={(token) => {
            setSimulatedRsvp((prev) => (prev ? { ...prev, token } : null));
          }}
        />
      )}

      {isNewEventOpen && (
        <NewEventModal
          onClose={() => setIsNewEventOpen(false)}
          onSave={handleCreateEvent}
          currentUser={currentUser}
          allUsers={orgUsers}
          allEvents={orgEvents}
          organizationId={activeOrg.id}
        />
      )}

      {isNewSongOpen && (
        <NewSongModal
          onClose={() => setIsNewSongOpen(false)}
          onSave={handleSaveSong}
          organizationId={activeOrg.id}
        />
      )}

      {editingSong && canManage && (
        <NewSongModal
          song={editingSong}
          onClose={() => setEditingSong(null)}
          onSave={handleUpdateSong}
          organizationId={activeOrg.id}
        />
      )}

      {isNewMusicianOpen && (
        <NewMusicianModal
          onClose={() => setIsNewMusicianOpen(false)}
          onSave={handleSaveMusician}
          organizationId={activeOrg.id}
        />
      )}

      {isSettingsOpen && (
        <SettingsModal
          onClose={() => setIsSettingsOpen(false)}
          activeOrg={activeOrg}
          canManageInvite={canManage}
          theme={theme}
          onChangeTheme={handleChangeTheme}
          onUpdateOrg={handleUpdateOrg}
          onRegenerateInvite={handleRegenerateInvite}
          onLeaveMinistry={handleLeaveMinistry}
          onLogout={handleLogout}
          onChangeType={currentUser.role === 'ADMIN' ? handleChangeType : undefined}
        />
      )}
    </div>
    </FunctionOptions.Provider>
    </MinistryKind.Provider>
    </Group.Provider>
  );
}
