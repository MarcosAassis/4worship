import React, { useContext, useEffect, useRef, useState } from 'react';
import {
  LayoutDashboard,
  CalendarDays,
  Music2,
  Users,
  Settings,
  LogOut,
  Sun,
  Moon,
  ChevronsUpDown,
  ChevronRight,
  CircleUser,
  Church,
  ChartColumn,
  ShieldCheck,
} from 'lucide-react';
import { AppTab, Organization, User } from '../types';
import { hasRepertoire, ministryType, roleLabels, say } from '../services/ministry';
import { AppTheme } from '../theme';
import { MinistryLogo } from './MinistryLogo';
import { MinistrySwitcher, type MinistryOption } from './MinistrySwitcher';
import { SideMenu } from './SideMenu';
import { ownsSwipe, swipeDirection, type Point } from '../services/swipe';
import { Avatar } from './Avatar';
import { Group } from './group';
import { GroupSheet, groupTools, LatestNotice, type ToolId } from './GroupSheets';
import logoOnLight from '../assets/4worship-horizontal-clara.svg';
import logoOnDark from '../assets/4worship-horizontal-escura.svg';

interface AppShellProps {
  currentTab: AppTab;
  setCurrentTab: (tab: AppTab) => void;
  activeOrg: Organization;
  currentUser: User;
  theme: AppTheme;
  onToggleTheme: () => void;
  onOpenSettings: () => void;
  /** "Meu perfil": abre a ficha da própria pessoa. */
  onOpenProfile: () => void;
  onLeaveMinistry: () => void;
  onLogout: () => void;
  /** Sair deste ministério de vez (só na nuvem). */
  onQuitMinistry?: () => void;
  pendingCount?: number;
  /** Ministérios da conta; o seletor só aparece quando há mais de um. */
  ministries?: MinistryOption[];
  onSelectMinistry?: (id: string) => void;
  onOtherMinistry?: () => void;
  /** Só para quem responde por uma igreja. */
  onOpenChurch?: () => void;
  /** Liderança, com o banco atualizado: tela de permissões. */
  givesPermissions?: boolean;
  children: React.ReactNode;
}

type NavItem = { id: AppTab; label: string; icon: React.ComponentType<{ className?: string }> };

const NAV: { group: string; items: NavItem[] }[] = [
  {
    group: 'Ministério',
    items: [
      { id: 'home', label: 'Início', icon: LayoutDashboard },
      { id: 'schedules', label: 'Escalas', icon: CalendarDays },
      { id: 'songs', label: 'Repertório', icon: Music2 },
      { id: 'musicians', label: 'Equipe', icon: Users },
      { id: 'panorama', label: 'Panorama', icon: ChartColumn },
      { id: 'permissions', label: 'Permissões', icon: ShieldCheck },
    ],
  },
];

const PAGE_TITLES: Record<AppTab, { title: string; subtitle: string }> = {
  home: { title: 'Início', subtitle: 'Visão geral do ministério' },
  schedules: { title: 'Escalas', subtitle: 'Cultos, equipe e repertório' },
  songs: { title: 'Repertório', subtitle: 'Tons, links e referências' },
  musicians: { title: 'Equipe', subtitle: 'Músicos, funções e indisponibilidade' },
  panorama: { title: 'Panorama de escalas', subtitle: 'Quantas houve e como a equipe respondeu' },
  permissions: { title: 'Permissões', subtitle: 'Quem pode mexer nas músicas' },
};

export const AppShell: React.FC<AppShellProps> = ({
  currentTab,
  setCurrentTab,
  activeOrg,
  currentUser,
  theme,
  onToggleTheme,
  onOpenSettings,
  onOpenProfile,
  onLeaveMinistry,
  onLogout,
  onQuitMinistry,
  pendingCount = 0,
  ministries = [],
  onSelectMinistry,
  onOtherMinistry,
  onOpenChurch,
  givesPermissions,
  children,
}) => {
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [switching, setSwitching] = useState(false);
  const canSwitch = ministries.length > 1;
  const [menuOpen, setMenuOpen] = useState(false);
  const swipeStart = useRef<Point | null>(null);
  const type = ministryType(activeOrg.type);
  const repertoire = hasRepertoire(type);
  const group = useContext(Group);
  const tools = group ? groupTools(type, group.extras) : [];
  const [toolId, setToolId] = useState<ToolId | null>(null);
  const openTool = (id: ToolId) => (id === 'profile' ? onOpenProfile() : setToolId(id));
  // Pode sumir com a janela aberta (o tipo mudou em outro aparelho).
  const tool = tools.find((t) => t.id === toolId);
  // A foto e o aviso mais recente vêm da mesma fonte das janelas.
  const me = group?.me ?? currentUser;
  const page =
    type === 'music'
      ? PAGE_TITLES[currentTab]
      : currentTab === 'schedules'
        ? { title: 'Escalas', subtitle: repertoire ? 'Cultos, apresentações e equipe' : 'Cultos e equipe' }
        : currentTab === 'musicians'
          ? { title: 'Equipe', subtitle: 'Membros, funções e indisponibilidade' }
          : { ...PAGE_TITLES[currentTab], subtitle: say(type, PAGE_TITLES[currentTab].subtitle) };

  // O título da aba do navegador só fala em louvor no ministério de música.
  useEffect(() => {
    if (type === 'music') return;
    const before = document.title;
    document.title = '4worship - Gestão de Grupos';
    return () => {
      document.title = before;
    };
  }, [type]);
  const visibleNav = NAV.map((section) => ({
    ...section,
    items: section.items.filter((item) => {
      if (item.id === 'songs' && !repertoire) return false;
      // Panorama é da liderança.
      if (item.id === 'panorama' && me.role === 'MUSICIAN') return false;
      if (item.id === 'permissions' && !givesPermissions) return false;
      return true;
    }),
  })).filter((section) => section.items.length > 0);

  const isDark = theme === 'dark';

  const NavButtons = ({ compact = false }: { compact?: boolean }) => (
    <>
      {visibleNav.map((section) => (
        <div key={section.group} className={compact ? '' : 'space-y-1'}>
          {!compact && (
            <p
              className={`px-3 pt-4 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] ${
                isDark ? 'text-white/35' : 'text-slate-400'
              }`}
            >
              {say(type, section.group)}
            </p>
          )}
          {section.items.map((item) => {
            const Icon = item.icon;
            const active = currentTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setCurrentTab(item.id);
                  setUserMenuOpen(false);
                }}
                className={`relative flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition ${
                  isDark
                    ? active
                      ? 'bg-white/10 text-white shadow-inner'
                      : 'text-white/60 hover:bg-white/5 hover:text-white'
                    : active
                      ? 'bg-indigo-50 text-indigo-950'
                      : 'text-slate-500 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                {active && (
                  <span
                    className={`absolute left-0 top-1/2 h-5 w-0.5 -translate-y-1/2 rounded-full ${
                      isDark ? 'bg-amber-400' : 'bg-amber-500'
                    }`}
                  />
                )}
                <Icon
                  className={`h-4 w-4 ${
                    isDark
                      ? active
                        ? 'text-amber-300'
                        : 'text-white/45'
                      : active
                        ? 'text-indigo-600'
                        : 'text-slate-400'
                  }`}
                />
                <span>{item.label}</span>
                {item.id === 'schedules' && pendingCount > 0 && (
                  <span
                    className={`ml-auto rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                      isDark
                        ? 'bg-amber-400/20 text-amber-200'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {pendingCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      ))}
      {tools.length > 0 && (
        <div className="space-y-1">
          <p
            className={`px-3 pt-4 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] ${
              isDark ? 'text-white/35' : 'text-slate-400'
            }`}
          >
            Atalhos
          </p>
          {tools
            .filter((t) => t.id !== 'profile')
            .map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                aria-haspopup="dialog"
                onClick={() => {
                  setToolId(id);
                  setUserMenuOpen(false);
                }}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm font-medium transition ${
                  isDark ? 'text-white/60 hover:bg-white/5 hover:text-white' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon className={`h-4 w-4 ${isDark ? 'text-white/45' : 'text-slate-400'}`} />
                <span>{label}</span>
              </button>
            ))}
        </div>
      )}
    </>
  );

  return (
    <div
      className="flex min-h-screen bg-[#f6f5f2] text-slate-900"
      // No celular, arrastar para a direita abre o menu. Janelas abertas ficam fora deste bloco no DOM.
      onTouchStart={(e) => {
        const target = e.target as Element;
        const usable =
          e.touches.length === 1 &&
          window.matchMedia('(max-width: 767px)').matches &&
          e.currentTarget.contains(target) &&
          !target.closest('dialog, [role="dialog"], .fixed.inset-0') &&
          !ownsSwipe(target, e.currentTarget);
        swipeStart.current = usable ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
      }}
      onTouchEnd={(e) => {
        const end = { x: e.changedTouches[0].clientX, y: e.changedTouches[0].clientY };
        if (swipeStart.current && swipeDirection(swipeStart.current, end) === 'right') setMenuOpen(true);
        swipeStart.current = null;
      }}
    >
      {/* Desktop sidebar */}
      <aside
        className={`hidden md:flex md:w-[248px] md:flex-col md:fixed md:inset-y-0 ${
          isDark
            ? 'bg-[#0c1222] text-white'
            : 'border-r border-slate-200 bg-white text-slate-900'
        }`}
      >
        <div className={`px-5 py-5 border-b ${isDark ? 'border-white/8' : 'border-slate-100'}`}>
          <img src={isDark ? logoOnDark : logoOnLight} alt="4worship" width={132} height={40} className="h-10 w-auto" />
          {activeOrg.churchName?.trim() ? (
            <p className={`mt-2 truncate text-[11px] ${isDark ? 'text-white/45' : 'text-slate-400'}`}>
              {activeOrg.churchName}
            </p>
          ) : null}
        </div>

        {onOpenChurch && (
          <button
            type="button"
            onClick={onOpenChurch}
            className="mx-3 mt-3 flex min-h-11 items-center gap-2 rounded-xl bg-teal-700 px-3 text-sm font-extrabold text-white hover:bg-teal-800"
          >
            <Church className="h-4 w-4" /> Visão da igreja
          </button>
        )}

        <nav className="sidebar-scroll flex-1 overflow-y-auto px-3 py-2">
          <NavButtons />
        </nav>

        <div className={`border-t p-3 space-y-2 ${isDark ? 'border-white/8' : 'border-slate-100'}`}>
          <div
            className={`flex items-center gap-2.5 rounded-xl px-2.5 py-2 ${
              isDark ? 'bg-white/5' : 'bg-slate-50'
            }`}
          >
            <MinistryLogo org={activeOrg} size="sm" className="rounded-xl" />
            <div className="min-w-0">
              <p className={`truncate text-xs font-medium ${isDark ? 'text-white/80' : 'text-slate-800'}`}>
                {activeOrg.name}
              </p>
              {activeOrg.churchName?.trim() ? (
                <p className={`truncate text-[10px] ${isDark ? 'text-white/40' : 'text-slate-400'}`}>
                  {activeOrg.churchName}
                </p>
              ) : null}
            </div>
          </div>

          <div className="relative">
            <button
              onClick={() => setUserMenuOpen(!userMenuOpen)}
              className={`flex w-full items-center gap-2.5 rounded-xl px-2 py-2 transition ${
                isDark ? 'hover:bg-white/5' : 'hover:bg-slate-50'
              }`}
            >
              <Avatar
                user={me}
                className={`h-8 w-8 rounded-xl text-[11px] ${
                  isDark ? 'bg-indigo-500/30 text-indigo-100' : 'bg-indigo-100 text-indigo-700'
                }`}
              />
              <div className="min-w-0 flex-1 text-left">
                <p className={`truncate text-xs font-semibold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                  {currentUser.name.replace(' (Você)', '')}
                </p>
                <p className={`truncate text-[10px] ${isDark ? 'text-white/40' : 'text-slate-400'}`}>
                  {roleLabels(type)[currentUser.role]}
                </p>
              </div>
            </button>
            {userMenuOpen && (
              <div
                className={`absolute bottom-full left-0 right-0 mb-1 rounded-xl border p-1.5 shadow-xl ${
                  isDark
                    ? 'border-white/10 bg-[#161d2e]'
                    : 'border-slate-200 bg-white'
                }`}
              >
                {tools.some((t) => t.id === 'profile') && (
                  <button
                    onClick={() => { onOpenProfile(); setUserMenuOpen(false); }}
                    className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs ${
                      isDark
                        ? 'text-white/70 hover:bg-white/5 hover:text-white'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    <CircleUser className="h-3.5 w-3.5" />
                    Meu perfil
                  </button>
                )}
                <button
                  onClick={() => { onOpenSettings(); setUserMenuOpen(false); }}
                  className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs ${
                    isDark
                      ? 'text-white/70 hover:bg-white/5 hover:text-white'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <Settings className="h-3.5 w-3.5" />
                  Configurações
                </button>
                <button
                  onClick={() => { onLeaveMinistry(); setUserMenuOpen(false); }}
                  className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs ${
                    isDark
                      ? 'text-white/70 hover:bg-white/5 hover:text-white'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <Users className="h-3.5 w-3.5" />
                  {say(type, 'Trocar de ministério')}
                </button>
                <button
                  onClick={() => { onLogout(); setUserMenuOpen(false); }}
                  className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs ${
                    isDark
                      ? 'text-rose-300 hover:bg-white/5'
                      : 'text-rose-600 hover:bg-rose-50'
                  }`}
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sair da conta
                </button>
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* Main column */}
      <div className="flex min-h-screen min-w-0 flex-1 flex-col md:pl-[248px]">
        {/* Mobile top bar */}
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200/80 bg-[#f6f5f2]/90 px-4 py-3 backdrop-blur-md md:hidden">
          <button
            onClick={() => setMenuOpen(true)}
            aria-label={`Abrir menu (atual: ${activeOrg.name})`}
            aria-haspopup="dialog"
            className="flex min-w-0 items-center gap-2.5"
          >
            <MinistryLogo org={activeOrg} size="sm" className="rounded-xl" />
            <div className="min-w-0 text-left">
              <p className="max-w-[180px] truncate text-sm font-extrabold leading-none">{activeOrg.name}</p>
              {activeOrg.churchName?.trim() ? (
                <p className="mt-0.5 max-w-[180px] truncate text-[10px] text-slate-500">{activeOrg.churchName}</p>
              ) : null}
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-indigo-600" />
          </button>
          <div className="flex shrink-0 items-center gap-1.5">
            {onOpenChurch && (
              <button
                type="button"
                onClick={onOpenChurch}
                aria-label="Visão da igreja"
                className="flex items-center gap-1 rounded-xl bg-teal-700 p-2 text-[11px] font-extrabold text-white shadow-xs"
              >
                <Church className="h-4 w-4" /> Igreja
              </button>
            )}
            <button
              onClick={onToggleTheme}
              aria-label={isDark ? 'Usar tema claro' : 'Usar tema escuro'}
              className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 shadow-xs"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              onClick={onOpenSettings}
              aria-label="Configurações"
              className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 shadow-xs"
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Desktop page header */}
        <header className="sticky top-0 z-20 hidden border-b border-slate-200/70 bg-[#f6f5f2]/80 px-8 py-4 backdrop-blur-md md:flex md:items-center md:justify-between">
          <div>
            <h1 className="text-lg font-extrabold tracking-tight text-slate-900">{page.title}</h1>
            <p className="text-xs text-slate-500">{page.subtitle}</p>
          </div>
          <div className="flex items-center gap-2">
            {canSwitch && (
              <button
                onClick={() => setSwitching(true)}
                aria-label={`${say(type, 'Trocar de ministério')} (atual: ${activeOrg.name})`}
                aria-haspopup="dialog"
                className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50 transition"
              >
                <span className="max-w-[220px] truncate">{activeOrg.name}</span>
                <ChevronsUpDown className="h-3.5 w-3.5 text-indigo-600" />
              </button>
            )}
            <button
              onClick={onToggleTheme}
              aria-label={isDark ? 'Usar tema claro' : 'Usar tema escuro'}
              className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 shadow-xs hover:bg-slate-50 transition"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              onClick={onOpenSettings}
              className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 shadow-xs hover:bg-slate-50 transition"
            >
              <Settings className="h-3.5 w-3.5" />
              Configurações
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 py-5 sm:px-6 md:px-8 md:py-7 pb-24 md:pb-8">
          {currentTab === 'home' && <LatestNotice onOpen={() => setToolId('notices')} />}
          {children}
        </main>
      </div>

      {menuOpen && (
        <SideMenu
          user={me}
          activeOrg={activeOrg}
          type={type}
          tools={tools}
          onTool={openTool}
          ministries={ministries}
          onSelect={(id) => onSelectMinistry?.(id)}
          onOther={() => (onOtherMinistry ?? onLeaveMinistry)()}
          onOpenChurch={onOpenChurch}
          onPanorama={me.role === 'MUSICIAN' ? undefined : () => setCurrentTab('panorama')}
          onPermissions={givesPermissions ? () => setCurrentTab('permissions') : undefined}
          onSettings={onOpenSettings}
          onQuit={onQuitMinistry}
          onLogout={onLogout}
          onClose={() => setMenuOpen(false)}
        />
      )}

      {tool && <GroupSheet key={tool.id} tool={tool} onClose={() => setToolId(null)} />}

      {switching && (
        <MinistrySwitcher
          ministries={ministries}
          activeId={activeOrg.id}
          onSelect={(id) => onSelectMinistry?.(id)}
          onOther={() => onOtherMinistry?.()}
          onClose={() => setSwitching(false)}
        />
      )}

      {/* Mobile bottom nav */}
      <nav
        aria-label="Navegação principal"
        className="safe-area-pb md:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 bg-white/95 px-1 pt-1.5 shadow-[0_-8px_24px_rgba(15,23,42,0.06)] backdrop-blur-md"
      >
        <div className="flex items-stretch justify-around">
          {visibleNav.flatMap((s) => s.items).filter((item) => item.id !== 'permissions').map((item) => {
            const Icon = item.icon;
            const active = currentTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setCurrentTab(item.id)}
                className={`flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-xl px-1 py-1.5 transition ${
                  active ? 'text-indigo-700' : 'text-slate-400'
                }`}
              >
                <div className="relative">
                  <Icon className={`h-5 w-5 ${active ? 'text-indigo-600' : ''}`} />
                  {item.id === 'schedules' && pendingCount > 0 && (
                    <span className="absolute -right-1.5 -top-0.5 h-2 w-2 rounded-full bg-amber-500 ring-2 ring-white" />
                  )}
                </div>
                <span className={`text-[10px] leading-tight ${active ? 'font-bold' : 'font-medium'}`}>
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
