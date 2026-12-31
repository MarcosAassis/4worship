import React, { useContext, useEffect, useRef, useState } from 'react';
import {
  CalendarDays,
  ChevronRight,
  Mail,
  MessageCircle,
  MoreVertical,
  Pencil,
  Plus,
  Repeat,
  Search,
  Settings,
  Trash2,
  User as UserIcon,
  ShieldCheck,
} from 'lucide-react';
import { AppTab, User, UserRole, InstrumentType, WorshipEvent, Organization } from '../types';
import { searchText } from '../services/songMedia';
import { FunctionOptions, MinistryKind } from './functionOptions';
import { roleLabels, say } from '../services/ministry';
import { Avatar } from './Avatar';
import { FunctionsDialog } from './FunctionsDialog';
import { InviteCodeCard } from './InviteCodeCard';
import { MemberProfile, ROLE_STYLES } from './MemberProfile';
import { MinistryLogo } from './MinistryLogo';
import type { MinistryOption } from './MinistrySwitcher';
import { Sheet } from './Sheet';
import { localIsoDate } from './UnavailabilityEditor';

interface MusiciansViewProps {
  musicians: User[];
  events: WorshipEvent[];
  activeOrg: Organization;
  canManage: boolean;
  /** Liderança, com o banco atualizado: quem mais pode mexer nas músicas. */
  onOpenPermissions?: () => void;
  currentUserId: string;
  onOpenNewMusician: () => void;
  onDeleteMusician: (id: string) => void;
  onUpdateMusician: (user: User) => void | Promise<boolean>;
  onRegenerateInvite: () => void;
  onOpenSettings: () => void;
  onNavigate: (tab: AppTab) => void;
  /** Na nuvem, o líder não altera outros líderes nem administradores. */
  canEditMember?: (member: User) => boolean;
  /** Só para administradores, na nuvem. */
  onChangeRole?: (member: User, role: UserRole) => void;
  /** Na nuvem: motivo nas datas bloqueadas e trava do período fechado. */
  unavailability?: { withReason?: boolean };
  /** Data de hoje no fuso do ministério. */
  today?: string;
  /** Na nuvem: entrar em outro ministério por código ou criar um. */
  onOtherMinistry?: () => void;
  /** Na nuvem: sair deste ministério. */
  onLeaveMinistry?: () => void;
  /** Pediram "Meu perfil": abre a própria ficha e avisa que abriu. */
  openOwn?: boolean;
  onOwnOpened?: () => void;
  /** Saiu da própria ficha (para a lista ou para a de outra pessoa). */
  onOwnClosed?: () => void;
  /** Na nuvem: integrações e conta, só na própria ficha. */
  account?: React.ReactNode;
  /** Na nuvem: os ministérios da conta, para trocar pela própria ficha. */
  ministries?: MinistryOption[];
  onSelectMinistry?: (id: string) => void;
}

const menuItem =
  'flex min-h-11 w-full items-center gap-2.5 rounded-lg px-3 text-left text-xs font-bold text-slate-700 hover:bg-slate-50';

export const MusiciansView: React.FC<MusiciansViewProps> = ({
  musicians,
  events,
  activeOrg,
  canManage,
  onOpenPermissions,
  currentUserId,
  onOpenNewMusician,
  onDeleteMusician,
  onUpdateMusician,
  onRegenerateInvite,
  onOpenSettings,
  onNavigate,
  canEditMember,
  onChangeRole,
  unavailability,
  today = localIsoDate(),
  onOtherMinistry,
  onLeaveMinistry,
  openOwn,
  onOwnOpened,
  onOwnClosed,
  account,
  ministries,
  onSelectMinistry,
}) => {
  // Também as que alguém já tem gravadas, mesmo que não sejam do tipo do ministério.
  const functions = [...new Set([...useContext(FunctionOptions), ...musicians.flatMap((m) => m.instruments)])];
  const kind = useContext(MinistryKind);
  const labels = roleLabels(kind);
  const [tab, setTab] = useState<'info' | 'members'>('members');
  const [searchQuery, setSearchQuery] = useState('');
  const [instrumentFilter, setInstrumentFilter] = useState<string>('ALL');
  const [profileId, setProfileId] = useState<string | null>(null);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [functionsId, setFunctionsId] = useState<string | null>(null);
  const listScroll = useRef(0);

  // A ficha é uma tela: o "voltar" do aparelho também volta para a lista.
  useEffect(() => {
    const onPop = () => setProfileId(window.history.state?.member ?? null);
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      if (window.history.state?.member) window.history.replaceState(null, '');
    };
  }, []);
  const openProfile = (id: string) => {
    listScroll.current = window.scrollY;
    window.history.pushState({ member: id }, '');
    setMenuId(null);
    setProfileId(id);
  };
  const closeProfile = () => (window.history.state?.member ? window.history.back() : setProfileId(null));
  useEffect(() => {
    window.scrollTo(0, profileId ? 0 : listScroll.current);
  }, [profileId]);
  useEffect(() => {
    if (!openOwn) return;
    if (profileId !== currentUserId) openProfile(currentUserId);
    onOwnOpened?.();
  }, [openOwn]);
  const wasOwn = useRef(false);
  useEffect(() => {
    if (profileId === currentUserId) wasOwn.current = true;
    else if (wasOwn.current) {
      wasOwn.current = false;
      onOwnClosed?.();
    }
  }, [profileId]);

  const find = (id: string | null) => musicians.find((m) => m.id === id);
  const profile = find(profileId);
  const menu = find(menuId);
  const editing = find(functionsId);
  // Removida (aqui ou em outro aparelho): volta para a lista.
  useEffect(() => {
    if (profileId && !profile) closeProfile();
  }, [profileId, profile]);

  const query = searchText(searchQuery.trim());
  const filtered = musicians.filter((m) => {
    if (instrumentFilter === 'UNASSIGNED' && m.instruments.length > 0) return false;
    if (instrumentFilter !== 'ALL' && instrumentFilter !== 'UNASSIGNED' && !m.instruments.includes(instrumentFilter as InstrumentType)) {
      return false;
    }
    return !query || [m.name, m.email, m.phone ?? '', ...m.instruments].some((text) => searchText(text).includes(query));
  });

  const canEditFunctions = (m: User) => canManage && (canEditMember?.(m) ?? true);
  const canEditDates = (m: User) => canManage || m.id === currentUserId;
  const canRemove = (m: User) => canEditFunctions(m) && (!canEditMember || m.id !== currentUserId);

  const functionsDialog = editing && canEditFunctions(editing) && (
    <FunctionsDialog
      key={editing.id}
      name={editing.name}
      own={[]}
      initial={editing.instruments}
      version={editing.instruments.join('|')}
      hint="O que a pessoa sabe fazer. A função de cada culto é escolhida na escala."
      emptyLabel="Salvar sem função"
      onConfirm={(instruments) => {
        void onUpdateMusician({ ...editing, instruments });
        setFunctionsId(null);
      }}
      onCancel={() => setFunctionsId(null)}
    />
  );

  if (profile) {
    return (
      <>
        <MemberProfile
          key={profile.id}
          member={profile}
          events={events}
          today={today}
          ministryName={activeOrg.name}
          onBack={closeProfile}
          canSeePrivate={canEditDates(profile)}
          onUpdate={onUpdateMusician}
          unavailability={unavailability}
          onEditFunctions={canEditFunctions(profile) ? () => setFunctionsId(profile.id) : undefined}
          onChangeRole={onChangeRole && profile.hasAccount ? (role) => onChangeRole(profile, role) : undefined}
          onRemove={canRemove(profile) ? () => onDeleteMusician(profile.id) : undefined}
          onLeave={profile.id === currentUserId ? onLeaveMinistry : undefined}
          account={profile.id === currentUserId ? account : undefined}
          ministries={profile.id === currentUserId ? ministries : undefined}
          activeMinistryId={activeOrg.id}
          onSelectMinistry={onSelectMinistry}
        />
        {functionsDialog}
      </>
    );
  }

  const tabButton = (id: 'info' | 'members', label: string) => (
    <button
      type="button"
      role="tab"
      aria-selected={tab === id}
      onClick={() => setTab(id)}
      className={`min-h-11 flex-1 border-b-2 px-3 text-xs font-bold transition ${
        tab === id ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-slate-500'
      }`}
    >
      {label}
    </button>
  );

  return (
    <div className="mx-auto max-w-2xl space-y-3">
      <h2 className="text-lg font-extrabold tracking-tight text-slate-900 md:hidden">Equipe</h2>
      <div role="tablist" aria-label="Equipe" className="flex border-b border-slate-200">
        {tabButton('info', 'Informações')}
        {tabButton('members', 'Membros')}
      </div>

      {tab === 'info' ? (
        <div role="tabpanel" className="space-y-3">
          <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3">
            <MinistryLogo org={activeOrg} size="lg" />
            <div className="min-w-0">
              <p className="break-words text-sm font-bold text-slate-900">{activeOrg.name}</p>
              {activeOrg.churchName?.trim() && <p className="break-words text-xs text-slate-500">{activeOrg.churchName}</p>}
              {activeOrg.city && activeOrg.city !== 'Não informado' && <p className="text-xs text-slate-500">{activeOrg.city}</p>}
            </div>
          </div>

          {canManage && <InviteCodeCard org={activeOrg} canRegenerate onRegenerate={onRegenerateInvite} />}

          <div className="rounded-2xl border border-slate-200 bg-white p-1">
            {[
              { label: 'Configurações', icon: Settings, onClick: onOpenSettings },
              { label: 'Escalas', icon: CalendarDays, onClick: () => onNavigate('schedules') },
              ...(onOtherMinistry ? [{ label: say(kind, 'Entrar em outro ministério ou criar'), icon: Repeat, onClick: onOtherMinistry }] : []),
            ].map(({ label, icon: Icon, onClick }) => (
              <button key={label} type="button" onClick={onClick} className={menuItem}>
                <Icon className="h-4 w-4 text-indigo-600" />
                <span className="min-w-0 flex-1">{label}</span>
                <ChevronRight className="h-4 w-4 text-slate-400" />
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div role="tabpanel" className="space-y-2">
          <div className="flex gap-2">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                aria-label="Buscar pessoa"
                placeholder="Buscar..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="min-h-11 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-2 text-xs text-slate-900 placeholder-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
            <select
              aria-label="Filtrar por função"
              value={instrumentFilter}
              onChange={(e) => setInstrumentFilter(e.target.value)}
              className="min-h-11 w-32 shrink-0 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-800 focus:border-indigo-500 focus:outline-none sm:w-48"
            >
              <option value="ALL">Funções</option>
              <option value="UNASSIGNED">Sem função definida</option>
              {functions.map((inst) => (
                <option key={inst} value={inst}>{inst}</option>
              ))}
            </select>
          </div>

          {onOpenPermissions && (
            <button
              type="button"
              onClick={onOpenPermissions}
              className="flex min-h-14 w-full items-center gap-3 rounded-xl border border-indigo-200 bg-indigo-50 px-3 text-left"
            >
              <ShieldCheck className="h-5 w-5 shrink-0 text-indigo-700" />
              <span className="min-w-0">
                <span className="block text-xs font-bold text-slate-900">Permissões</span>
                <span className="block text-[11px] text-slate-600">Quem pode mexer nas músicas</span>
              </span>
            </button>
          )}

          {canManage && (
            <button type="button" onClick={onOpenNewMusician} className="flex min-h-11 items-center gap-2 rounded-lg px-1 text-xs font-bold text-indigo-700">
              <Plus className="h-4 w-4" /> Novo membro
            </button>
          )}

          {filtered.length !== musicians.length && (
            <p aria-live="polite" className="text-[11px] text-slate-500">{filtered.length} de {musicians.length}</p>
          )}
          {!filtered.length ? (
            <p className="rounded-xl border border-dashed border-slate-200 bg-white p-6 text-center text-xs text-slate-500">
              {musicians.length ? 'Ninguém com esse nome ou função.' : 'A equipe ainda está vazia.'}
            </p>
          ) : (
            <ul className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
              {filtered.map((m) => (
                <li key={m.id} data-testid="team-member" className="flex items-center border-b border-slate-100 pr-1 last:border-b-0">
                  <button type="button" onClick={() => openProfile(m.id)} className="flex min-h-14 min-w-0 flex-1 items-center gap-2.5 py-2 pl-3 text-left hover:bg-slate-50">
                    <Avatar user={m} className="h-9 w-9 rounded-full bg-indigo-600 text-xs text-white" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-bold text-slate-900">{m.name}</span>
                        {m.role !== 'MUSICIAN' && (
                          <span className={`shrink-0 rounded-md border px-1.5 text-[10px] font-bold ${ROLE_STYLES[m.role]}`}>
                            {labels[m.role]}
                          </span>
                        )}
                      </span>
                      <span className="block truncate text-[11px] text-slate-500">
                        {m.instruments.join(', ') || 'Sem função definida'}
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    aria-label={`Opções de ${m.name}`}
                    onClick={() => setMenuId(m.id)}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
                  >
                    <MoreVertical className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {menu && (
        <Sheet label={`Opções de ${menu.name}`} title={menu.name} onClose={() => setMenuId(null)}>
          <div className="safe-area-pb min-h-0 overflow-y-auto p-2">
            <button type="button" onClick={() => openProfile(menu.id)} className={menuItem}>
              <UserIcon className="h-4 w-4 text-indigo-600" /> Ver ficha
            </button>
            {canEditFunctions(menu) && (
              <button
                type="button"
                onClick={() => {
                  setMenuId(null);
                  setFunctionsId(menu.id);
                }}
                className={menuItem}
              >
                <Pencil className="h-4 w-4 text-indigo-600" /> Editar funções
              </button>
            )}
            {menu.phone?.replace(/\D/g, '') && (
              <a href={`https://wa.me/${menu.phone.replace(/\D/g, '')}`} target="_blank" rel="noreferrer" className={menuItem}>
                <MessageCircle className="h-4 w-4 text-emerald-600" /> WhatsApp
              </a>
            )}
            {menu.email && (
              <a href={`mailto:${menu.email}`} className={menuItem}>
                <Mail className="h-4 w-4 text-indigo-600" /> E-mail
              </a>
            )}
            {canRemove(menu) && (
              <button
                type="button"
                onClick={() => {
                  setMenuId(null);
                  onDeleteMusician(menu.id);
                }}
                className={menuItem}
              >
                <Trash2 className="h-4 w-4 text-rose-600" /> Remover da equipe
              </button>
            )}
          </div>
        </Sheet>
      )}
      {functionsDialog}
    </div>
  );
};
