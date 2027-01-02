import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import type {
  AppTab,
  Organization,
  ScheduleMember,
  Song,
  User,
  UserRole,
  WorshipEvent,
} from '../types';
import { AppShell } from '../components/AppShell';
import { PermissionsView } from '../components/PermissionsView';
import { canEditSetlist, canEditSongs } from '../services/permissions';
import { PanoramaView } from '../components/PanoramaView';
import { AuthOnboarding, type RemoteAuth } from '../components/AuthOnboarding';
import { AutoScheduleModal } from '../components/AutoScheduleModal';
import { Group, type GroupData } from '../components/group';
import { FunctionChanges } from '../components/FunctionChanges';
import { canSuggestFor, ORIGINAL_INSTRUMENTS } from '../services/autoSchedule';
import { FunctionOptions, MinistryKind } from '../components/functionOptions';
import { functionsOf, hasRepertoire, ministryType, say, typeChangeWarnings, typeInfo } from '../services/ministry';
import { DashboardOverview } from '../components/DashboardOverview';
import { SchedulesView } from '../components/SchedulesView';
import { ScheduleDetailModal } from '../components/ScheduleDetailModal';
import { SongsRepertoireView } from '../components/SongsRepertoireView';
import { MusiciansView } from '../components/MusiciansView';
import { NewEventModal } from '../components/NewEventModal';
import { NewSongModal } from '../components/NewSongModal';
import { NewMusicianModal } from '../components/NewMusicianModal';
import { SettingsModal } from '../components/SettingsModal';
import { SessionStore } from '../services/sessionStore';
import { normalizeInviteCode, takeChurchInvite } from '../services/inviteCode';
import { hasStarted, todayIn } from '../services/dates';
import { describePublishResult } from '../services/publishResult';
import { personStatus, personStatuses, visibleEvents } from '../services/roster';
import { uuid } from '../services/ids';
import { AppTheme, applyTheme } from '../theme';
import * as api from './db';
import { loadBilling, renews, RENEWAL_WARNING, syncBilling, takeBillingReturn } from './billing';
import { PlanSection } from './PlanSection';
import { FullTeamNotice } from './SeatRequests';
import { ChurchDashboard } from './ChurchDashboard';
import { ChurchInviteScreen, ChurchInviteSheet, ChurchSection, titled } from './Churches';
import { TERMS_VERSION } from '../config/legal';
import { setErrorReportToken } from '../services/errorReport';
import { DeleteAccountDialog } from './DeleteAccount';
import { TermsGate, useTerms } from './TermsGate';
import { IntegrationsCard } from './IntegrationsCard';
import { DeviceSettings } from './DeviceSettings';
import { disablePush, unsubscribeBrowser } from './push';
import { RosterExtras } from './RosterExtras';
import { notify } from './server';
import {
  isOpen,
  relevantSubstitutions,
  SubstitutionCard,
  SubstitutionList,
  SubstitutionRequest,
  type SubstitutionActions,
} from './Substitutions';
import { planImport } from './importData';
import { ImportSection, type ImportResult } from './ImportSection';
import {
  endIfDeleted,
  errorMessage,
  googleEnabled,
  googleReturn,
  linkReturn,
  planLimit,
  hasStoredSession,
  linkError,
  openedWithLogin,
  onAuth,
  openedFromRecovery,
  startGoogle,
  supabase,
} from './supabase';
import { useOrgData } from './useOrgData';

const ORG_KEY = '4worship_org';
const CODE_KEY = '4worship_codigo';

// O código do convite precisa sobreviver à confirmação do e-mail.
const urlCode = normalizeInviteCode(new URLSearchParams(window.location.search).get('codigo') || '');
if (urlCode) localStorage.setItem(CODE_KEY, urlCode);

// Convite de responsável por igreja: guardado como o do ministério, mas sai logo da barra de endereço.
const CHURCH_INVITE_KEY = '4worship_convite_igreja';
/** Sem perguntar, só entra quem abriu o link há pouco. */
const DIRECT_INVITE_MS = 60 * 60_000;
const linkedChurch = takeChurchInvite(window.location.href);
if (linkedChurch.code) {
  localStorage.setItem(CHURCH_INVITE_KEY, JSON.stringify({ code: linkedChurch.code, at: Date.now() }));
  window.history.replaceState(window.history.state, '', linkedChurch.clean);
}

// Volta do pagamento ou do portal do Stripe.
const urlBilling = takeBillingReturn();

function savedChurchInvite(): { code: string; at: number } {
  try {
    const { code, at } = JSON.parse(localStorage.getItem(CHURCH_INVITE_KEY) ?? 'null') ?? {};
    return { code: typeof code === 'string' ? code : '', at: Number(at) || 0 };
  } catch {
    return { code: '', at: 0 };
  }
}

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
        // Sem sessão (saída ou sessão vencida), este aparelho deixa de receber avisos.
        // Uma sessão vencida ao abrir o app pode chegar só como INITIAL_SESSION.
        // Sem internet a sessão continua guardada, e a inscrição é mantida.
        if (!next && (event === 'SIGNED_OUT' || !hasStoredSession())) {
          void unsubscribeBrowser().catch(() => undefined);
        }
        setErrorReportToken(next?.access_token);
        // O aviso de conta excluída não passa para a próxima conta.
        if (next) setFarewell(null);
        setSession(next);
      }),
    [],
  );

  const userId = session?.user.id ?? null;
  const terms = useTerms(session?.user);
  const [deletingAccount, setDeletingAccount] = useState(false);
  // Voltou do Google para terminar a exclusão desta conta.
  const resumeDelete = useRef(googleReturn?.deleteUserId);
  // Voltou de "Conectar conta Google": Meu perfil abre com o resultado.
  const [linkedGoogle, setLinkedGoogle] = useState(linkReturn);
  const [google, setGoogle] = useState(false);
  useEffect(() => void googleEnabled().then(setGoogle), []);
  const [farewell, setFarewell] = useState<string | null>(null);
  const [memberships, setMemberships] = useState<api.Membership[] | null>(null);
  const [membershipError, setMembershipError] = useState<string | null>(null);
  const [orgId, setOrgId] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [chooserNotice, setChooserNotice] = useState<string | null>(null);
  /** O banco recebeu a migração 001200. Sem ela, todo ministério é de música. */
  const [typesReady, setTypesReady] = useState(false);
  /** Igrejas pelas quais a conta responde. undefined: carregando. null: sem a migração 002200, nada de igreja aparece. */
  const [churches, setChurches] = useState<api.Church[] | null | undefined>(undefined);
  const [showChurch, setShowChurch] = useState(false);
  const [showInvite, setShowInvite] = useState(false);
  /** Código do link de convite de igreja ainda não respondido. */
  const [churchInvite, setChurchInvite] = useState(() => savedChurchInvite().code);
  const forgetChurchInvite = () => {
    localStorage.removeItem(CHURCH_INVITE_KEY);
    setChurchInvite('');
  };
  const [openedChurch, setOpenedChurch] = useState<string>();
  const churchRequest = useRef(0);
  /** Sobe a cada mudança feita na igreja, para a seção Plano consultar de novo. */
  const [churchVersion, setChurchVersion] = useState(0);
  const loadChurches = useCallback(async () => {
    const request = (churchRequest.current += 1);
    if (!userId) return setChurches(undefined);
    try {
      const list = await api.myChurches();
      if (request === churchRequest.current) setChurches(list);
    } catch {
      // Sem resposta: fica o que já estava. Na primeira vez, o app abre sem o que é de igreja.
      if (request === churchRequest.current) setChurches((current) => (current === undefined ? null : current));
    }
  }, [userId]);

  const loadMemberships = useCallback(
    async (preferred?: string) => {
      if (!userId) return;
      try {
        const list = await api.loadMemberships(userId);
        if (!list.length && (await endIfDeleted())) return;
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
    setDeletingAccount(Boolean(userId && userId === resumeDelete.current));
    void loadMemberships();
  }, [loadMemberships, userId]);

  useEffect(() => {
    if (orgId) localStorage.setItem(ORG_KEY, orgId);
  }, [orgId]);

  useEffect(() => {
    if (!userId) return setTypesReady(false);
    void api.hasMinistryTypes().then(setTypesReady);
  }, [userId, orgId, choosing]);

  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef(0);
  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 5000);
  }, []);

  // Escolheu outra conta no Google: nada é excluído, e a pessoa fica sabendo.
  useEffect(() => {
    if (!userId || !resumeDelete.current || userId === resumeDelete.current) return;
    resumeDelete.current = undefined;
    setFarewell('Você entrou com outra conta do Google. Nenhuma conta foi excluída.');
    showToast('Você entrou com outra conta do Google. Nenhuma conta foi excluída.');
  }, [userId, showToast]);

  const store = useOrgData(userId ? orgId : null, showToast, useCallback(() => void loadMemberships(), [loadMemberships]));
  const { data } = store;

  // Fotos que sobraram de uma saída ou exclusão sem internet. Também sem ministério: a igreja pode ter sido apagada.
  const shownExtras = data?.extras ? data.org.id : null;
  useEffect(() => {
    if (userId) void api.cleanPhotoLeftovers();
  }, [userId, shownExtras]);

  // Foto e aniversário da pessoa nos outros grupos dela: ao entrar, criar ou trocar de ministério.
  const ownIds = memberships?.map((m) => m.memberId).join();
  useEffect(() => {
    if (userId && ownIds) void api.syncProfile(userId).then((changed) => changed && store.reload());
  }, [userId, ownIds, orgId]);

  // Ministério da tela agora: o que ficou em andamento no anterior não aparece neste.
  const shownOrg = useRef(orgId);
  shownOrg.current = orgId;
  const [switching, setSwitching] = useState(false);
  /** Grava o que falta e só então troca. A tela é desmontada antes: nada do anterior fica nela. */
  const openMinistry = async (id: string) => {
    setSwitching(true);
    // O aviso antigo sai antes de gravar: um "Não salvo" desta gravação tem de continuar na tela.
    window.clearTimeout(toastTimer.current);
    setToast(null);
    try {
      await store.flushAll();
    } finally {
      setOrgId(id);
      setSwitching(false);
    }
  };

  const [currentTab, setCurrentTab] = useState<AppTab>('home');
  const publishing = useRef(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  // A grade do panorama abre a escala direto na equipe.
  const [detailTab, setDetailTab] = useState<'summary' | 'members'>('summary');
  const [isNewEventOpen, setIsNewEventOpen] = useState(false);
  const [isNewSongOpen, setIsNewSongOpen] = useState(false);
  const [editingSong, setEditingSong] = useState<Song | null>(null);
  const [isNewMusicianOpen, setIsNewMusicianOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  /** Pediram "Meu perfil": a tela da equipe abre a própria ficha. */
  const [openOwn, setOpenOwn] = useState(false);
  const openProfile = useCallback(() => {
    setCurrentTab('musicians');
    setOpenOwn(true);
  }, []);
  /** Trocou de ministério pela ficha: ela abre de novo no outro. */
  const profileAfterSwitch = useRef<string | null>(null);
  /** O resultado do Google já foi levado à tela: ao sair dela, some. */
  const linkShown = useRef(false);
  const [billingReturn, setBillingReturn] = useState(urlBilling);
  const [suggesting, setSuggesting] = useState(false);
  const [copyFrom, setCopyFrom] = useState<WorshipEvent | null>(null);
  const [theme, setTheme] = useState<AppTheme>(() => SessionStore.getTheme());

  useEffect(() => applyTheme(theme), [theme]);

  useEffect(() => {
    setChurches(undefined);
    setShowChurch(false);
    setShowInvite(false);
    setOpenedChurch(undefined);
  }, [userId]);
  // Banco sem igreja: o convite não tem o que fazer.
  useEffect(() => {
    if (userId && churches === null) forgetChurchInvite();
  }, [userId, churches]);
  useEffect(() => {
    void loadChurches();
  }, [loadChurches, orgId, choosing, isSettingsOpen, showChurch]);
  // Deixou de responder por todas: a janela não volta sozinha depois.
  useEffect(() => {
    if (churches && !churches.length) setShowChurch(false);
  }, [churches]);

  // Outra conta ou outro ministério: nada aberto do anterior fica na tela.
  useEffect(() => {
    setCurrentTab('home');
    setDetailId(null);
    setEditingSong(null);
    setIsNewEventOpen(false);
    setIsNewSongOpen(false);
    setIsNewMusicianOpen(false);
    setIsSettingsOpen(false);
    setOpenOwn(false);
    setSuggesting(false);
  }, [userId, orgId]);

  // Toque na notificação: abre a escala de /?eventId=.
  const [linkedEvent, setLinkedEvent] = useState(
    () => new URLSearchParams(window.location.search).get('eventId') ?? googleReturn?.eventId ?? null,
  );
  useEffect(() => {
    const onMessage = (message: MessageEvent) => {
      if (message.data?.type !== 'open') return;
      setLinkedEvent(new URL(message.data.url).searchParams.get('eventId'));
      void store.reload();
    };
    navigator.serviceWorker?.addEventListener('message', onMessage);
    return () => navigator.serviceWorker?.removeEventListener('message', onMessage);
  }, [store.reload]);
  // Músico não vê rascunho. Só para a tela: as gravações partem do que o banco entregou.
  const myMemberId = memberships?.find((m) => m.organizationId === orgId)?.memberId;
  const myRole = data?.users.find((u) => u.id === myMemberId)?.role;
  const events = useMemo(
    () => visibleEvents(data?.events ?? [], Boolean(myRole && myRole !== 'MUSICIAN'), myMemberId),
    [data, myRole, myMemberId],
  );
  // A escala aberta saiu (voltou para rascunho ou foi excluída): não reabre sozinha depois.
  useEffect(() => {
    if (detailId && data && !events.some((e) => e.id === detailId)) setDetailId(null);
  }, [detailId, data, events]);
  useEffect(() => {
    if (!linkedEvent || !events.some((e) => e.id === linkedEvent)) return;
    setDetailId(linkedEvent);
    setLinkedEvent(null);
    window.history.replaceState({}, '', window.location.pathname);
  }, [linkedEvent, events]);

  // Voltando do Stripe, as Configurações abrem na seção Plano.
  const loadedOrg = data?.org.id;
  useEffect(() => {
    if (billingReturn && loadedOrg) setIsSettingsOpen(true);
  }, [billingReturn, loadedOrg]);
  useEffect(() => {
    if (!linkedGoogle || linkedGoogle !== userId || !loadedOrg || linkShown.current) return;
    linkShown.current = true;
    openProfile();
  }, [linkedGoogle, userId, loadedOrg]);
  const forgetLinkResult = () => {
    if (!linkShown.current) return;
    linkShown.current = false;
    setLinkedGoogle(undefined);
  };
  useEffect(() => {
    if (currentTab !== 'musicians') forgetLinkResult();
  }, [currentTab]);
  useEffect(() => {
    if (!loadedOrg || profileAfterSwitch.current !== loadedOrg) return;
    profileAfterSwitch.current = null;
    openProfile();
  }, [loadedOrg]);

  const songs = useMemo(() => data?.songs.filter((s) => !s.archivedAt) ?? [], [data]);

  const handleChangeTheme = (next: AppTheme) => {
    setTheme(next);
    SessionStore.setTheme(next);
  };

  const closeDeletion = () => {
    resumeDelete.current = undefined;
    setDeletingAccount(false);
  };

  /** `keepInvite`: só quando a pessoa troca de conta para usar o convite de igreja. */
  const leaveAccount = async (keepInvite: boolean) => {
    resumeDelete.current = undefined;
    linkShown.current = false;
    setLinkedGoogle(undefined);
    await store.flushAll();
    // A conta que sai não continua recebendo aviso neste aparelho.
    await disablePush().catch(() => undefined);
    // Só este aparelho: os outros continuam conectados.
    const { error } = await supabase!.auth.signOut({ scope: 'local' });
    if (error) {
      showToast(`Não foi possível sair. ${errorMessage(error)}`);
      return;
    }
    // O ministério usado por último continua guardado para a próxima entrada.
    forgetCode();
    if (!keepInvite) forgetChurchInvite();
  };
  const logout = () => leaveAccount(false);

  /** A conta já não existe no banco: desliga os avisos e limpa este aparelho. */
  const accountDeleted = async () => {
    setFarewell('Sua conta foi excluída.');
    await unsubscribeBrowser().catch(() => undefined);
    localStorage.removeItem(ORG_KEY);
    forgetCode();
    forgetChurchInvite();
    await supabase!.auth.signOut({ scope: 'local' });
    closeDeletion();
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
    await store.flushAll();
    await loadMemberships(id);
  };

  // Entrou, saiu ou criou uma igreja: o nome muda na troca de ministérios.
  const churchChanged = () => {
    setChurchVersion((version) => version + 1);
    return Promise.all([loadChurches(), loadMemberships(shownOrg.current ?? undefined)]);
  };

  const current = memberships?.find((m) => m.organizationId === orgId);
  // Sem ministério, a visão da igreja já é a tela inicial: basta sair da escolha de ministério.
  const openMyChurch = () => {
    setIsSettingsOpen(false);
    if (memberships?.length) setShowChurch(true);
    else setChoosing(false);
  };

  const remote: RemoteAuth = {
    churchInvited: Boolean(churchInvite),
    recovering: recovering && Boolean(session),
    // O resultado de "Conectar" é de quem estava com a conta aberta: não vai para a tela de entrada.
    notice: farewell ?? chooserNotice ?? (linkReturn && !session ? null : linkError),
    deleteAccount: () => setDeletingAccount(true),
    ministryTypes: typesReady,
    churches: Boolean(churches),
    openChurchInvite: churches ? () => setShowInvite(true) : undefined,
    churchCandidate:
      current?.role === 'ADMIN' && !current.church ? { id: current.organizationId, name: current.organizationName } : undefined,
    createChurchFor: async (name, organizationId) => {
      try {
        await api.createChurch(name, organizationId);
      } catch (error) {
        return errorMessage(error);
      }
      showToast('Igreja criada.');
      await enterMinistry(organizationId);
      await loadChurches();
      return null;
    },
    openMyChurch: churches?.length ? openMyChurch : undefined,
    ministries: (memberships ?? []).map((m) => ({
      id: m.organizationId,
      name: m.organizationName,
      churchName: m.church ?? m.churchName,
    })),
    signIn: async (email, password) => {
      setFarewell(null);
      const { error } = await supabase!.auth.signInWithPassword({ email, password });
      if (!error) return null;
      if (google && error.code === 'invalid_credentials') {
        return `${errorMessage(error)} Se você usa o Google, toque em “Entrar com Google”.`;
      }
      return error.code === 'email_not_confirmed' ? 'confirm' : errorMessage(error);
    },
    signInWithGoogle: google
      ? () => {
          setFarewell(null);
          return startGoogle({ eventId: linkedEvent ?? undefined });
        }
      : undefined,
    signUp: async (name, email, password, phone) => {
      const { data: result, error } = await supabase!.auth.signUp({
        email,
        password,
        options: {
          // A caixa de aceite é obrigatória na tela; o banco grava no primeiro acesso.
          data: { name, phone: phone || undefined, terms_version: TERMS_VERSION },
          emailRedirectTo: window.location.origin,
        },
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
    createMinistry: async ({ logoUrl, newChurch, ...fields }) => {
      const input = newChurch ? { ...fields, churchName: newChurch } : fields;
      try {
        const id = await api.createOrganization({ ...input, phone: metadata?.phone });
        if (logoUrl) {
          const { type: _type, ...identity } = input;
          await api
            .updateOrg({ id, ...identity, logoUrl } as Organization)
            .catch(() => showToast(say(input.type, 'Ministério criado, mas a imagem não foi salva.')));
        }
        if (newChurch) {
          // O ministério já existe: repetir o formulário criaria outro.
          await api
            .createChurch(newChurch, id)
            .catch((error) =>
              showToast(
                `${say(input.type, 'Ministério criado, mas a igreja não.')} ${errorMessage(error)} Tente de novo em Configurações.`,
              ),
            );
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
        const full = planLimit(error);
        if (full?.church) {
          return `As vagas da igreja para esta equipe acabaram (${full.people} de ${full.limit} ${full.limit === 1 ? 'pessoa' : 'pessoas'}). Peça a quem lidera a equipe para falar com o responsável pela igreja.`;
        }
        if (full) {
          return `Esta equipe está completa: ${full.people} de ${full.limit} ${full.limit === 1 ? 'pessoa' : 'pessoas'} do plano do ministério. Peça ao administrador para mudar de plano e tente de novo.`;
        }
        return errorMessage(error);
      }
    },
    selectMinistry: (id) => {
      forgetCode();
      setChooserNotice(null);
      setChoosing(false);
      if (id !== orgId) void openMinistry(id);
    },
    leaveMinistry: async (id) => {
      const name = memberships?.find((m) => m.organizationId === id)?.organizationName;
      const billing = await loadBilling(id);
      const warning = billing?.is_payer && renews(billing) ? `\n\n${RENEWAL_WARNING}` : '';
      if (!confirm(`Sair de ${name}? Você deixa de ver as escalas e precisará do código para voltar.${warning}`)) return;
      try {
        await store.flushAll();
        // Os nomes dos arquivos são lidos antes; só quem enviou os apaga depois de sair.
        const mine = memberships?.find((m) => m.organizationId === id)?.memberId;
        const photos = mine ? await api.photoFiles(id, mine) : [];
        await api.leaveOrganization(id);
        await api.removePhotoFiles(photos);
        syncBilling();
        setChooserNotice(null);
        if (id === orgId) {
          localStorage.removeItem(ORG_KEY);
          setOrgId(null);
        }
        setMemberships((list) => list?.filter((m) => m.organizationId !== id) ?? null);
      } catch (error) {
        setChooserNotice(errorMessage(error));
        // Pedido de dentro do ministério (ficha da pessoa), onde o aviso da tela inicial não aparece.
        if (!choosing) showToast(errorMessage(error));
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

  return (
    <>
      {renderPage()}
      {showInvite && session && !recovering && (
        <ChurchInviteSheet
          onClose={() => setShowInvite(false)}
          onAccepted={async (name) => {
            await loadChurches();
            setShowInvite(false);
            showToast(`Agora você responde pela ${titled(name)}.`);
            openMyChurch();
          }}
        />
      )}
      {deletingAccount && session && (
        <DeleteAccountDialog
          userId={session.user.id}
          email={session.user.email ?? ''}
          flush={store.flushAll}
          onChurchChanged={() => void loadMemberships(orgId ?? undefined)}
          onDeleted={accountDeleted}
          onClose={closeDeletion}
          identities={(session.user.identities ?? []).map((identity) => identity.provider)}
          returned={
            session.user.id === resumeDelete.current
              ? linkError
                ? { error: linkError }
                : { confirmed: openedWithLogin }
              : undefined
          }
        />
      )}
    </>
  );

  function renderPage() {
  if (session === undefined) return <Screen>Carregando…</Screen>;
  if (session && !recovering) {
    if (terms.status === 'checking') return <Screen>Carregando…</Screen>;
    if (terms.status === 'needed') {
      return (
        <>
          {toastView}
          <TermsGate
            onAccept={terms.acceptNow}
            onLogout={logout}
            onDeleteAccount={() => setDeletingAccount(true)}
          />
        </>
      );
    }
    if (!memberships) {
      return membershipError ? failure(membershipError, () => void loadMemberships()) : <Screen>Carregando…</Screen>;
    }
  }

  const invitedCode = localStorage.getItem(CODE_KEY) ?? '';

  if (switching) return <Screen>Trocando de ministério…</Screen>;

  if (session && !recovering && memberships && churchInvite && churches !== null) {
    if (churches === undefined) return <Screen>Carregando…</Screen>;
    // Conta criada há pouco, ainda sem nada, com o link recém-aberto: não precisa confirmar.
    const direct =
      !memberships.length &&
      !churches.length &&
      Date.now() - Date.parse(session.user.created_at) < 24 * 60 * 60_000 &&
      Date.now() - savedChurchInvite().at < DIRECT_INVITE_MS;
    return (
      <>
        {toastView}
        <ChurchInviteScreen
          key={session.user.id}
          code={churchInvite}
          direct={direct}
          email={session.user.email ?? ''}
          onDismiss={forgetChurchInvite}
          onLogout={() => void leaveAccount(true)}
          onAccepted={async (churchId, name) => {
            const already = churches.some((c) => c.id === churchId);
            await loadChurches();
            forgetChurchInvite();
            setOpenedChurch(churchId);
            showToast(
              already ? `Você já respondia pela ${titled(name)}; o papel continua o mesmo.` : `Agora você responde pela ${titled(name)}.`,
            );
            setIsSettingsOpen(false);
            setChoosing(false);
            if (memberships.length) setShowChurch(true);
          }}
        />
      </>
    );
  }

  // Visão da igreja: aberta a partir do ministério, ou direto para quem não tem ministério nenhum.
  if (session && !recovering && memberships && (showChurch || (!memberships.length && !choosing))) {
    if (churches === undefined) return <Screen>Carregando…</Screen>;
    if (churches?.length) {
      const solo = !memberships.length;
      const shown = memberships.find((m) => m.organizationId === orgId);
      return (
        <>
          {toastView}
          <ChurchDashboard
            churches={churches}
            initialId={openedChurch}
            types={Object.fromEntries(memberships.map((m) => [m.organizationId, ministryType(m.type)]))}
            theme={theme}
            onToggleTheme={() => handleChangeTheme(theme === 'dark' ? 'light' : 'dark')}
            onChanged={churchChanged}
            onBack={
              solo
                ? undefined
                : { label: choosing || !shown ? 'Voltar' : `Voltar para ${shown.organizationName}`, run: () => setShowChurch(false) }
            }
            onMinistry={solo ? () => setChoosing(true) : undefined}
            onInvite={() => setShowInvite(true)}
            onLogout={logout}
            onDeleteAccount={() => setDeletingAccount(true)}
          />
        </>
      );
    }
  }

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

  const { org, users } = data;
  // Quem excluiu a conta só aparece no histórico (nomes em escalas passadas).
  const team = users.filter((u) => !u.removedAt);
  const canManage = me.role !== 'MUSICIAN';
  const editsSongs = canEditSongs(me, data.permissions);
  // Tela de permissões: liderança, banco atualizado e ministério que usa músicas.
  const givesPermissions = canManage && data.permissions !== null && hasRepertoire(ministryType(org.type));
  const detail = events.find((e) => e.id === detailId) ?? null;
  const pendingCount = events.reduce(
    (n, e) =>
      // O ministro do dia vê o rascunho, mas ainda não há o que responder nele.
      !canManage && e.status === 'DRAFT'
        ? n
        : n + personStatuses(e.members.filter((m) => !m.user.removedAt)).filter((s) => s === 'PENDING').length,
    0,
  );

  const today = todayIn(org.timeZone);
  const type = ministryType(org.type);
  // O tipo pode mudar com o Repertório aberto (aqui ou por outro administrador): volta ao início.
  // Quem deixou de ser da liderança não fica no Panorama.
  const tab: AppTab =
    (currentTab === 'songs' && !hasRepertoire(type)) ||
    (currentTab === 'panorama' && !canManage) ||
    (currentTab === 'permissions' && !givesPermissions)
      ? 'home'
      : currentTab;
  // Função nova só é aceita pelo banco atualizado; ministério de outro tipo já é dele.
  const functionOptions = type === 'music' && !data.extraFunctions ? ORIGINAL_INSTRUMENTS : functionsOf(type);
  const ministryOptions = (memberships ?? []).map((m) => ({
    id: m.organizationId,
    name: m.organizationId === org.id ? org.name : m.organizationName,
    churchName: m.church ?? (m.organizationId === org.id ? org.churchName : m.churchName),
    role: m.organizationId === org.id ? me.role : m.role,
    type: m.organizationId === org.id ? type : ministryType(m.type),
  }));
  const upcomingDrafts = events.filter((e) => canSuggestFor(e, org.timeZone));

  /** Aviso para juntar à confirmação quando a mudança atinge quem paga a assinatura. */
  const payerWarning = async (member: User) => {
    if (member.role !== 'ADMIN') return '';
    const billing = await loadBilling(org.id);
    // O banco só diz o nome de quem paga quando não é quem está usando.
    const pays = member.id === me.id ? billing?.is_payer : billing?.payer_name === member.name;
    return pays && renews(billing) ? `\n\n${RENEWAL_WARNING}` : '';
  };

  const respond = async (event: WorshipEvent, eventMemberId: string, status: 'CONFIRMED' | 'DECLINED', reason?: string) => {
    await store.flushEvent(event.id);
    // A resposta é da pessoa: vale para todas as funções dela (mesmo sem a migração 001800).
    const mine = event.members.filter((m) => m.userId === event.members.find((l) => l.id === eventMemberId)?.userId);
    const ok = await store.commit(async () => {
      for (const line of mine) await api.respond(line.id, status, reason);
    });
    if (!ok) return false;
    if (status === 'CONFIRMED') showToast('Presença confirmada.');
    else {
      const sent = await notify('rsvp_declined', eventMemberId);
      showToast(
        sent > 0
          ? 'Recusa registrada. A liderança recebeu uma notificação.'
          : 'Recusa registrada. Se for em cima da hora, avise a liderança.',
      );
    }
    return true;
  };

  /** A função de quem já respondeu mudou: grava e manda o aviso. */
  const announceFunctionChange = async (eventId: string, eventMemberId: string) => {
    if (!(await store.flushEvent(eventId))) return;
    await store.reload();
    const event = store.dataRef.current?.events.find((e) => e.id === eventId);
    if (event?.status !== 'PUBLISHED' || hasStarted(event, data.org.timeZone)) return;
    const sent = await notify('function_changed', eventMemberId);
    showToast(
      sent > 0
        ? 'A pessoa recebeu uma notificação para confirmar a nova função.'
        : 'Nenhuma notificação saiu. Avise a pessoa por WhatsApp ou copie o link.',
    );
  };

  const publish = async (event: WorshipEvent) => {
    if (!canManage || publishing.current) return;
    publishing.current = true;
    try {
      await store.flushEvent(event.id);
      let current = store.dataRef.current?.events.find((e) => e.id === event.id);
      if (!current) return;
      if (current.date < today) return showToast('A data já passou: a escala não pode ser publicada.');
      if (current.status === 'PUBLISHED') {
        if (!confirm('A escala já está publicada. Notificar a equipe de novo no celular?')) return;
      } else {
        current = { ...current, status: 'PUBLISHED' };
        store.saveEvent(current);
        if (!(await store.flushEvent(event.id))) return;
      }
      showToast('Escala publicada. Notificando a equipe…');
      const devices = await notify('event_published', current.id);
      // Trocou de ministério enquanto o aviso saía: o resultado não é deste.
      if (shownOrg.current === org.id) showToast(describePublishResult(devices));
    } finally {
      publishing.current = false;
    }
  };

  const removeEvent = (id: string) => {
    if (!confirm('Deseja realmente excluir esta escala?')) return;
    void store.flushEvent(id).then(async () => {
      if (await store.commit(() => api.deleteEvent(id))) showToast('Escala removida.');
    });
  };

  const unpublish = async (event: WorshipEvent) => {
    if (!confirm('Voltar para rascunho? Os links de confirmação param de funcionar até publicar de novo.')) return;
    await store.flushEvent(event.id);
    if (await store.commit(() => api.unpublishEvent(event.id))) showToast('A escala voltou para rascunho.');
  };

  const substitutionActions: SubstitutionActions = {
    respond: async (item, accept) => {
      if (!(await store.commit(() => api.respondSubstitution(item.id, accept)))) return;
      if (accept) void notify('substitution_accepted', item.id);
      showToast(accept ? 'Aceite registrado. Falta a liderança aprovar.' : 'Resposta registrada.');
    },
    decide: async (item, approve) => {
      await store.flushEvent(item.eventId);
      if (!(await store.commit(() => api.decideSubstitution(item.id, approve)))) return;
      void notify('substitution_decided', item.id);
      showToast(approve ? 'Substituição aprovada. A escala foi atualizada.' : 'Substituição recusada.');
    },
    assign: async (item, memberId) => {
      await store.flushEvent(item.eventId);
      if (!(await store.commit(() => api.assignSubstitution(item.id, memberId)))) return;
      void notify('substitution_decided', item.id);
      showToast('Substituição feita. Quem entrou ainda precisa confirmar.');
    },
    cancel: async (item) => {
      if (!confirm('Cancelar este pedido de substituição?')) return;
      if (await store.commit(() => api.cancelSubstitution(item.id))) showToast('Pedido cancelado.');
    },
  };
  const substitutionProps = {
    events,
    users,
    me,
    canManage,
    timeZone: org.timeZone,
    ...substitutionActions,
  };
  const relevant = relevantSubstitutions(data.substitutions, events, org.timeZone);

  const requestSubstitution = async (eventMemberId: string, reason: string) => {
    let id = '';
    const ok = await store.commit(async () => {
      id = await api.requestSubstitution(eventMemberId, reason);
    });
    if (ok) {
      void notify('substitution_requested', id);
      showToast('Pedido enviado à liderança.');
    }
    return ok;
  };

  const unavailability = {
    withReason: true,
  };

  const eventTop = (event: WorshipEvent) => {
    const open = event.status === 'PUBLISHED' && !hasStarted(event, org.timeZone);
    const requests = relevant.filter((s) => s.eventId === event.id);
    const mine = event.members.filter(
      (m) => open && m.userId === me.id && !data.substitutions.some((s) => s.eventMemberId === m.id && isOpen(s)),
    );
    if (!requests.length && !mine.length) return null;
    return (
      <div className="space-y-2">
        {requests.length > 0 && <SubstitutionList items={requests} {...substitutionProps} />}
        {mine.length > 0 && (
          <SubstitutionRequest
            options={mine.map((line) => ({ lineId: line.id, instrument: line.instrument }))}
            onSend={requestSubstitution}
          />
        )}
      </div>
    );
  };

  const memberExtras = (event: WorshipEvent) => (lines: ScheduleMember[]) => lines[0].user.removedAt ? null : (
    <RosterExtras
      lines={lines}
      canManage={canManage}
      canLink={event.status === 'PUBLISHED' && !hasStarted(event, org.timeZone)}
      canMarkNoShow={event.status !== 'DRAFT' && event.date <= today && personStatus(lines) !== 'DECLINED'}
      onCreateLink={async () => {
        await store.flushEvent(event.id);
        let token = '';
        const ok = await store.commit(async () => {
          token = await api.createRsvpLink(lines[0].id);
        });
        return ok ? `${window.location.origin}/#rsvp=${token}` : null;
      }}
      onRevoke={async () => {
        const revoke = async () => {
          for (const line of lines) await api.revokeRsvpLinks(line.id);
        };
        if (await store.commit(revoke)) showToast('Links cancelados.');
      }}
      onNoShow={async (value) => {
        await store.flushEvent(event.id);
        const mark = async () => {
          // Quem recusou uma das funções avisou: o banco não aceita falta nela.
          for (const line of lines.filter((m) => (value ? m.status !== 'DECLINED' : m.noShowAt))) {
            await api.setNoShow(line.id, value);
          }
        };
        if (await store.commit(mark)) {
          showToast(value ? 'Falta registrada.' : 'Falta desfeita.');
        }
      }}
    />
  );

  const homeExtra = (
    <>
      <FunctionChanges events={events} userId={me.id} today={today} onOpen={(evt) => setDetailId(evt.id)} />
      <SubstitutionCard items={relevant} {...substitutionProps} />
    </>
  );

  /** Aviso quando o banco ainda não guarda capa nem duração. */
  const songNotice = (partial: boolean) =>
    partial ? ' Capa e duração não foram salvas: falta atualizar o banco.' : '';

  const addSong = async (song: Song) => {
    let partial = false;
    const ok = await store.commit(async () => {
      partial = await api.insertSong(song);
    });
    if (ok) showToast(`"${song.title}" adicionada ao repertório.${songNotice(partial)}`);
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
      const plan = planImport(content, { organizationId: org.id, ...fresh, users: fresh.users.filter((u) => !u.removedAt) }, uuid);
      result.skipped = plan.skipped;
      if (!plan.songs.length && !plan.events.length) return result;
      if (!confirm(`Importar ${plan.songs.length} músicas e ${plan.events.length} escalas para ${org.name}?`)) return null;
      // Um item recusado é anotado e não impede os outros.
      await store.commit(async () => {
        const refused = new Set<string>();
        let partial = 0;
        for (const song of plan.songs) {
          try {
            if (await api.insertSong(song)) partial += 1;
            result.songs += 1;
          } catch (error) {
            refused.add(song.id);
            result.skipped.push(`Música "${song.title}": ${errorMessage(error)}`);
          }
        }
        if (partial) {
          result.skipped.push(`Capa e duração de ${partial} música(s) ficaram de fora: falta atualizar o banco.`);
        }
        if (!fresh.rehearsal && plan.events.some((e) => e.rehearsalDate)) {
          result.skipped.push('Os ensaios ficaram de fora: falta atualizar o banco.');
        }
        for (const event of plan.events) {
          const label = `Escala "${event.title}" (${event.date})`;
          const setlist = event.setlist.filter((item) => !refused.has(item.songId));
          if (setlist.length < event.setlist.length) {
            result.skipped.push(`${label}: entrou sem as músicas recusadas.`);
          }
          try {
            // A finalidade só vale na dança (e só o banco atualizado tem a coluna).
            await api.insertEvent({
              ...event,
              setlist,
              purpose: type === 'dance' ? event.purpose : undefined,
              ...(!fresh.rehearsal && { rehearsalDate: undefined, rehearsalTime: undefined, rehearsalLocation: undefined }),
            });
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

  const group: GroupData = {
    me,
    team,
    today,
    canManage,
    isAdmin: me.role === 'ADMIN',
    extras: data.extras,
    notices: data.notices,
    publishNotice: (body) => {
      // O mesmo id numa nova tentativa não publica duas vezes.
      const id = uuid();
      return store.commit(() => api.insertNotice(id, org.id, body)).then((ok) => {
        if (ok) void notify('notice_published', id);
        return ok;
      });
    },
    deleteNotice: (id) => store.commit(() => api.deleteNotice(id)),
    // O que é da própria pessoa vale em todos os grupos; o que o administrador remove, só neste.
    saveBirthday: (user, value) =>
      store.commit(() =>
        user.id === me.id ? api.saveOwnBirthday(session!.user.id, value) : api.saveBirthday(org.id, user.id, value),
      ),
    savePhoto: (user, photo) =>
      store.commit(() => {
        if (user.id !== me.id) return photo ? api.savePhoto(org.id, user.id, photo) : api.deletePhoto(org.id, user.id);
        return photo ? api.saveOwnPhoto(session!.user.id, photo) : api.deleteOwnPhoto(session!.user.id);
      }),
    updateMember: store.saveMember,
    unavailability,
  };

  return (
    <Group.Provider value={group}>
    <MinistryKind.Provider value={type}>
    <FunctionOptions.Provider value={functionOptions}>
    <div key={org.id} className="min-h-screen selection:bg-indigo-500 selection:text-white">
      {toastView}
      {store.saving && (
        <p className="pointer-events-none fixed bottom-20 left-3 z-[60] rounded-lg bg-slate-900/90 px-2.5 py-1.5 text-[11px] font-semibold text-white md:bottom-3">
          Salvando…
        </p>
      )}

      <AppShell
        currentTab={tab}
        setCurrentTab={setCurrentTab}
        activeOrg={org}
        currentUser={me}
        theme={theme}
        onToggleTheme={() => handleChangeTheme(theme === 'dark' ? 'light' : 'dark')}
        onOpenSettings={() => setIsSettingsOpen(true)}
        onOpenProfile={openProfile}
        onLeaveMinistry={() => setChoosing(true)}
        onLogout={logout}
        onQuitMinistry={() => void remote.leaveMinistry(org.id)}
        pendingCount={pendingCount}
        ministries={ministryOptions}
        onSelectMinistry={(id) => void openMinistry(id)}
        onOtherMinistry={() => setChoosing(true)}
        onOpenChurch={churches?.length ? openMyChurch : undefined}
        givesPermissions={givesPermissions}
      >
        {tab === 'home' && (
          <DashboardOverview
            events={events}
            songs={songs}
            musicians={team}
            activeOrg={org}
            currentUserName={me.name}
            currentUser={me}
            canManage={canManage}
            onOpenNewEvent={() => setIsNewEventOpen(true)}
            onOpenNewSong={() => setIsNewSongOpen(true)}
            canAddSong={editsSongs}
            onSuggest={canManage && upcomingDrafts.length ? () => setSuggesting(true) : undefined}
            onOpenSettings={() => setIsSettingsOpen(true)}
            onSelectEvent={(evt) => setDetailId(evt.id)}
            onNavigateToTab={setCurrentTab}
            onUpdateMusician={store.saveMember}
            extra={homeExtra}
            unavailability={unavailability}
            today={today}
          />
        )}

        {tab === 'schedules' && (
          <SchedulesView
            onDuplicate={canManage ? setCopyFrom : undefined}
            events={events}
            readOnly={!canManage}
            meId={me.id}
            today={today}
            onSelectEvent={(evt) => setDetailId(evt.id)}
            onOpenNewEvent={() => setIsNewEventOpen(true)}
            onSuggest={canManage && upcomingDrafts.length ? () => setSuggesting(true) : undefined}
            onDeleteEvent={removeEvent}
          />
        )}

        {tab === 'songs' && (
          <SongsRepertoireView
            songs={songs}
            organizationId={org.id}
            canManage={canManage}
            canEdit={editsSongs}
            readOnly={!editsSongs}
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

        {tab === 'permissions' && data.permissions && (
          <PermissionsView
            team={team}
            permissions={data.permissions}
            onSave={(member, next) => store.commit(() => api.setPermissions(member.id, next))}
            onBack={() => setCurrentTab('musicians')}
            onInvite={() => setCurrentTab('musicians')}
          />
        )}

        {tab === 'panorama' && (
          <PanoramaView
            events={events}
            team={team}
            today={today}
            onNewEvent={() => setIsNewEventOpen(true)}
            onOpenEvent={(evt, showTeam) => {
              setDetailTab(showTeam ? 'members' : 'summary');
              setDetailId(evt.id);
            }}
          />
        )}

        {tab === 'musicians' && me.role === 'ADMIN' && (
          <FullTeamNotice organizationId={org.id} teamSize={team.length} churchVersion={churchVersion} />
        )}

        {tab === 'musicians' && (
          <MusiciansView
            musicians={team}
            events={events}
            activeOrg={org}
            canManage={canManage}
            onOpenPermissions={givesPermissions ? () => setCurrentTab('permissions') : undefined}
            currentUserId={me.id}
            onOpenNewMusician={() => setIsNewMusicianOpen(true)}
            onUpdateMusician={store.saveMember}
            canEditMember={(m) => me.role === 'ADMIN' || m.id === me.id || m.role === 'MUSICIAN'}
            onChangeRole={
              me.role === 'ADMIN'
                ? async (member, role: UserRole) => {
                    const warning = role === 'ADMIN' ? '' : await payerWarning(member);
                    const question =
                      member.id === me.id
                        ? 'Mudar o seu próprio papel? Você pode perder o acesso de administrador.'
                        : warning && `Mudar o papel de ${member.name}?`;
                    if (shownOrg.current !== org.id) return;
                    if (question && !confirm(question + warning)) return;
                    if (await store.commit(() => api.setRole(member.id, role))) {
                      syncBilling();
                      showToast('Papel alterado.');
                      await loadMemberships(shownOrg.current ?? org.id);
                    }
                  }
                : undefined
            }
            onDeleteMusician={async (id) => {
              const member = team.find((u) => u.id === id);
              const warning = member ? await payerWarning(member) : '';
              if (shownOrg.current !== org.id) return;
              if (!confirm(`Remover este membro? Ele sai das escalas. Depois, gere um novo código para que não volte.${warning}`)) return;
              const photos = data.extras ? await api.photoFiles(org.id, id) : [];
              if (await store.commit(() => api.deleteMember(id))) {
                await api.removePhotoFiles(photos);
                syncBilling();
                showToast('Membro removido.');
              }
              else if (users.find((u) => u.id === id)?.role === 'ADMIN') {
                showToast('Administrador não removido. Mude antes o “Papel no app” dessa pessoa e tente de novo.');
              }
            }}
            onRegenerateInvite={regenerate}
            unavailability={unavailability}
            today={today}
            onOpenSettings={() => setIsSettingsOpen(true)}
            onNavigate={setCurrentTab}
            onOtherMinistry={() => setChoosing(true)}
            onLeaveMinistry={() => void remote.leaveMinistry(org.id)}
            openOwn={openOwn}
            onOwnOpened={() => setOpenOwn(false)}
            onOwnClosed={forgetLinkResult}
            ministries={ministryOptions}
            onSelectMinistry={(id) => {
              profileAfterSwitch.current = id;
              void openMinistry(id);
            }}
            account={
              <IntegrationsCard
                key={session!.user.id}
                userId={session!.user.id}
                available={google}
                returned={linkedGoogle === session!.user.id ? { error: linkError } : undefined}
                flush={store.flushAll}
              />
            }
          />
        )}

      </AppShell>

      {detail && (
        <ScheduleDetailModal
          onDuplicate={
            canManage
              ? (source) => {
                  setDetailId(null);
                  setCopyFrom(source);
                }
              : undefined
          }
          key={detail.id}
          event={detail}
          initialTab={detailTab}
          onDelete={canManage ? removeEvent : undefined}
          allEvents={events}
          allUsers={team}
          allSongs={songs}
          readOnly={!canManage}
          canEditSetlist={canEditSetlist(detail, me, data.permissions, org.timeZone)}
          currentUserId={me.id}
          onRespond={(memberId, status, reason) => void respond(detail, memberId, status, reason)}
          onClose={() => {
            setDetailTab('summary');
            setDetailId(null);
            void store.flushEvent(detail.id);
          }}
          onSaveEvent={store.saveEvent}
          onPublish={publish}
          topSlot={eventTop(detail)}
          memberExtras={memberExtras(detail)}
          onUnpublish={canManage ? () => void unpublish(detail) : undefined}
          today={today}
          started={hasStarted(detail, org.timeZone)}
          timeZone={org.timeZone}
          rehearsal={data.rehearsal}
          onFunctionChanged={(memberId) => void announceFunctionChange(detail.id, memberId)}
          openRequests={new Set(data.substitutions.filter(isOpen).map((s) => s.eventMemberId))}
        />
      )}

      {suggesting && canManage && (
        <AutoScheduleModal
          targets={upcomingDrafts}
          events={events}
          users={team}
          timeZone={org.timeZone}
          onApply={(updated) => {
            updated.forEach(store.saveEvent);
            void store.flushAll();
          }}
          onClose={() => setSuggesting(false)}
        />
      )}


      {(isNewEventOpen || copyFrom) && (
        <NewEventModal
          source={copyFrom ?? undefined}
          onClose={() => {
            setIsNewEventOpen(false);
            setCopyFrom(null);
          }}
          onSave={async (event) => {
            const ok = await store.commit(() => api.insertEvent(event));
            if (ok) showToast(`Escala "${event.title}" criada.`);
            return ok;
          }}
          currentUser={me}
          allUsers={team}
          allEvents={events}
          allSongs={songs}
          today={today}
          rehearsal={data.rehearsal}
          organizationId={org.id}
        />
      )}

      {isNewSongOpen && (
        <NewSongModal onClose={() => setIsNewSongOpen(false)} onSave={addSong} organizationId={org.id} />
      )}

      {editingSong && editsSongs && (
        <NewSongModal
          song={editingSong}
          onClose={() => setEditingSong(null)}
          onSave={async (song) => {
            let partial = false;
            const ok = await store.commit(async () => {
              partial = await api.updateSong(song);
            });
            if (ok) showToast(`"${song.title}" atualizada.${songNotice(partial)}`);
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
          onClose={() => {
            setIsSettingsOpen(false);
            setBillingReturn(null);
          }}
          activeOrg={org}
          canManageInvite={canManage}
          theme={theme}
          onChangeTheme={handleChangeTheme}
          onUpdateOrg={(updated) => store.commit(() => api.updateOrg(updated))}
          onRegenerateInvite={regenerate}
          onLeaveMinistry={() => setChoosing(true)}
          onLogout={logout}
          onChangeType={
            typesReady && me.role === 'ADMIN'
              ? async (next) => {
                  if (next === type) return;
                  const warnings = typeChangeWarnings(next, team, events, songs.length);
                  if (!confirm([`Mudar o tipo para ${typeInfo(next).label}? Nada é apagado.`, ...warnings].join('\n'))) return;
                  await store.flushAll();
                  if (await store.commit(() => api.setMinistryType(org.id, next))) {
                    showToast(say(next, 'Tipo do ministério alterado.'));
                    await loadMemberships(shownOrg.current ?? org.id);
                  }
                }
              : undefined
          }
        >
          {churches && (
            <ChurchSection
              key={`igreja-${org.id}`}
              organizationId={org.id}
              type={type}
              isAdmin={me.role === 'ADMIN'}
              churches={churches}
              onChanged={churchChanged}
              onOpenMyChurch={openMyChurch}
              onOpenInvite={() => setShowInvite(true)}
              showToast={showToast}
            />
          )}
          <PlanSection
            key={org.id}
            organizationId={org.id}
            teamSize={team.length}
            churchVersion={churchVersion}
            returned={billingReturn}
            flush={store.flushAll}
          />
          <DeviceSettings
            timeZone={org.timeZone}
            onChangeTimeZone={
              canManage ? (zone) => void store.commit(() => api.updateTimeZone(org.id, zone)) : undefined
            }
          />
          {canManage && <ImportSection onImport={importFile} />}
          {google && (
            <p className="border-t border-slate-200 pt-5 text-xs text-slate-500">
              Conta Google: conecte ou desconecte em{' '}
              <button
                type="button"
                onClick={() => {
                  setIsSettingsOpen(false);
                  setBillingReturn(null);
                  openProfile();
                }}
                className="min-h-11 font-bold text-indigo-700 underline"
              >
                Meu perfil
              </button>
              .
            </p>
          )}
          <section className="space-y-2 border-t border-slate-200 pt-5">
            <p className="text-sm font-bold text-slate-900">Sua conta</p>
            <p className="text-xs text-slate-500">Apaga os seus dados pessoais de todos os {say(type, 'ministérios')}.</p>
            <button
              type="button"
              onClick={() => setDeletingAccount(true)}
              className="rounded-xl border border-rose-200 px-4 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50"
            >
              Excluir minha conta
            </button>
          </section>
        </SettingsModal>
      )}
    </div>
    </FunctionOptions.Provider>
    </MinistryKind.Provider>
    </Group.Provider>
  );

  async function regenerate() {
    if (!confirm('O código atual deixa de funcionar. Gerar um novo?')) return;
    if (await store.commit(() => api.regenerateCode(orgId!))) showToast('Novo código gerado. Envie para a equipe.');
  }
  }
}
