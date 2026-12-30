import React, { useEffect, useState } from 'react';
import {
  Music2,
  ArrowRight,
  ArrowLeft,
  KeyRound,
  LogIn,
  UserPlus,
  PlusCircle,
  Church,
  Users,
  ImagePlus,
} from 'lucide-react';
import { MinistryType, Organization, User } from '../types';
import { MINISTRY_TYPES, typeInfo, say } from '../services/ministry';
import {
  findOrganizationByCode,
  generateInviteCode,
  normalizeInviteCode,
} from '../services/inviteCode';
import { SessionStore } from '../services/sessionStore';
import logoOnDark from '../assets/4worship-horizontal-escura.svg';
import { compressImageFile } from '../theme';
import { TermsCheckbox } from './TermsCheckbox';
import { GoogleButton } from './GoogleButton';

type Step = 'login' | 'choice' | 'create' | 'join' | 'confirm' | 'forgot' | 'newPassword';

/** Login e ministérios na nuvem. Cada função devolve a mensagem de erro, ou null. */
export interface RemoteAuth {
  signIn: (email: string, password: string) => Promise<string | null | 'confirm'>;
  signUp: (name: string, email: string, password: string, phone: string) => Promise<string | null | 'confirm'>;
  resendConfirmation: (email: string) => Promise<string | null>;
  requestReset: (email: string) => Promise<string | null>;
  setPassword: (password: string) => Promise<string | null>;
  /** Ausente quando o projeto não tem o login com Google ligado. */
  signInWithGoogle?: () => Promise<string | null>;
  createMinistry: (input: {
    name: string;
    churchName?: string;
    city: string;
    logoUrl?: string;
    type: MinistryType;
    /** Criar também a igreja com este nome, com o ministério dentro dela. */
    newChurch?: string;
  }) => Promise<string | null>;
  /** O banco recebeu a migração 002200: dá para criar uma igreja. */
  churches: boolean;
  /** O ministério atual, quando a pessoa o administra e ele não está em uma igreja. */
  churchCandidate?: { id: string; name: string };
  /** Cria a igreja com um ministério que já existe. */
  createChurchFor: (name: string, organizationId: string) => Promise<string | null>;
  /** Só para quem é responsável por uma igreja. */
  openMyChurch?: () => void;
  /** Abriu um link de convite de responsável por igreja: a conta entra direto nela. */
  churchInvited?: boolean;
  /** Usar um convite de responsável por igreja (com a migração 002200). */
  openChurchInvite?: () => void;
  /** O banco recebeu a migração 001200: dá para escolher o tipo. */
  ministryTypes: boolean;
  joinMinistry: (code: string) => Promise<string | null>;
  ministries: { id: string; name: string; churchName?: string }[];
  selectMinistry: (id: string) => void;
  leaveMinistry: (id: string) => void;
  recovering: boolean;
  notice: string | null;
  deleteAccount: () => void;
}

interface AuthOnboardingProps {
  currentUser: User | null;
  users: User[];
  organizations: Organization[];
  initialCode?: string;
  onLogin?: (user: User) => void;
  onCreateMinistry?: (org: Organization, owner: User) => void;
  onJoinMinistry?: (org: Organization, member: User) => void;
  remote?: RemoteAuth;
  onLogout: () => void;
}

export const AuthOnboarding: React.FC<AuthOnboardingProps> = ({
  currentUser,
  users = [],
  organizations = [],
  initialCode = '',
  onLogin,
  onCreateMinistry,
  onJoinMinistry,
  onLogout,
  remote,
}) => {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(remote?.notice ?? null);
  const minPassword = remote ? 8 : 4;

  /** Uma ação por vez, com o botão travado enquanto a nuvem responde. */
  const withBusy = async (task: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await task();
    } finally {
      setBusy(false);
    }
  };

  const [step, setStep] = useState<Step>(remote?.recovering ? 'newPassword' : currentUser ? 'choice' : 'login');
  const [authMode, setAuthMode] = useState<'login' | 'register'>(remote?.churchInvited ? 'register' : 'login');

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [acceptedTerms, setAcceptedTerms] = useState(false);

  const [code, setCode] = useState(initialCode);
  const [codeError, setCodeError] = useState<string | null>(null);

  const [type, setType] = useState<MinistryType>('music');
  const canChooseType = remote?.ministryTypes ?? true;
  const [ministryName, setMinistryName] = useState('');
  const [asChurch, setAsChurch] = useState(false);
  const [newMinistry, setNewMinistry] = useState(false);
  const [churchName, setChurchName] = useState('');
  const [city, setCity] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [logoUrl, setLogoUrl] = useState<string | undefined>();
  const [logoError, setLogoError] = useState<string | null>(null);

  useEffect(() => {
    if (remote?.recovering) {
      setStep('newPassword');
    } else if (currentUser) {
      setStep(initialCode ? 'join' : 'choice');
    } else {
      setStep('login');
    }
  }, [currentUser?.id, initialCode, remote?.recovering]);

  useEffect(() => {
    if (initialCode) setCode(normalizeInviteCode(initialCode));
  }, [initialCode]);

  const submitLogin = (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (remote) {
      void withBusy(async () => {
        const result = await remote.signIn(email.trim(), password);
        if (result === 'confirm') setStep('confirm');
        else setAuthError(result);
      });
      return;
    }
    const account = SessionStore.findAccount(email);
    if (!account || account.password !== password) {
      setAuthError('E-mail ou senha incorretos.');
      return;
    }
    const user = users.find((u) => u.id === account.userId)
      || users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
    if (!user) {
      setAuthError('Conta não encontrada. Crie uma conta nova.');
      return;
    }
    onLogin?.(user);
  };

  const submitRegister = (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!name.trim() || !email.trim() || password.length < minPassword) {
      setAuthError(`Preencha nome, e-mail e uma senha com pelo menos ${minPassword} caracteres.`);
      return;
    }
    if (remote) {
      if (!acceptedTerms) {
        setAuthError('Para criar a conta, aceite os Termos de uso e a Política de privacidade.');
        return;
      }
      void withBusy(async () => {
        const result = await remote.signUp(name.trim(), email.trim(), password, phone.trim());
        if (result === 'confirm') setStep('confirm');
        else setAuthError(result);
      });
      return;
    }
    if (SessionStore.findAccount(email)) {
      setAuthError('Este e-mail já tem conta. Entre com a senha.');
      return;
    }

    const user: User = {
      id: `usr_${Date.now()}`,
      name: name.trim(),
      email: email.trim(),
      phone: phone.trim(),
      role: 'MUSICIAN',
      organizationId: null,
      instruments: [],
      weeklyAvailability: [],
      blockedDates: [],
      createdAt: new Date().toISOString(),
    };

    SessionStore.saveUser(user, { setSession: true });
    SessionStore.saveAccount({ email: user.email, password, userId: user.id });
    onLogin?.(user);
  };

  /** Igreja com o ministério atual, sem criar outro. */
  const existing = asChurch && !newMinistry ? remote?.churchCandidate : undefined;

  const submitCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    if (asChurch && !churchName.trim()) {
      setCreateError('Informe o nome da igreja.');
      return;
    }
    if (remote && existing) {
      setCreateError(null);
      void withBusy(async () => setCreateError(await remote.createChurchFor(churchName.trim(), existing.id)));
      return;
    }
    if (!ministryName.trim()) {
      setCreateError(say(type, 'Informe o nome do ministério.'));
      return;
    }

    if (remote) {
      setCreateError(null);
      void withBusy(async () => {
        setCreateError(
          await remote.createMinistry({
            name: ministryName.trim(),
            churchName: churchName.trim() || undefined,
            city: city.trim(),
            logoUrl,
            type: canChooseType ? type : 'music',
            newChurch: asChurch ? churchName.trim() : undefined,
          }),
        );
      });
      return;
    }

    const now = new Date().toISOString();
    const org: Organization = {
      id: `org_${Date.now()}`,
      name: ministryName.trim(),
      churchName: churchName.trim() || undefined,
      city: city.trim() || '',
      logoUrl,
      type,
      leadersCount: 1,
      musiciansCount: 1,
      inviteCode: generateInviteCode(),
      inviteCodeUpdatedAt: now,
    };

    const owner: User = {
      ...currentUser,
      organizationId: org.id,
      role: 'ADMIN',
    };

    onCreateMinistry?.(org, owner);
  };

  const submitJoin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    if (remote) {
      setCodeError(null);
      void withBusy(async () => setCodeError(await remote.joinMinistry(code)));
      return;
    }
    const org = findOrganizationByCode(organizations, code);
    if (!org) {
      setCodeError('Código inválido. Peça o código atualizado ao líder ou administrador.');
      return;
    }

    const member: User = {
      ...currentUser,
      organizationId: org.id,
      role: currentUser.organizationId === org.id ? currentUser.role : 'MUSICIAN',
      instruments: currentUser.organizationId === org.id ? currentUser.instruments : [],
    };

    onJoinMinistry?.(org, member);
  };

  return (
    <div className="min-h-screen bg-[#0c1222] text-white">
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -left-24 -top-24 h-80 w-80 rounded-full bg-indigo-500/20 blur-3xl" />
        <div className="absolute bottom-0 right-0 h-96 w-96 rounded-full bg-violet-600/10 blur-3xl" />
      </div>

      <div className="relative mx-auto flex min-h-screen max-w-lg flex-col justify-center px-4 py-10">
        <div className="mb-8">
          <img src={logoOnDark} alt="4worship" width={145} height={44} className="h-11 w-auto" />
          <p className="mt-2 text-xs text-white/45">Gestão de ministérios da igreja</p>
        </div>

        <div className="rounded-3xl border border-white/10 bg-white/[0.04] p-6 shadow-2xl backdrop-blur-sm sm:p-8">
          {step === 'login' && (
            <div className="space-y-5">
              <div>
                <h1 className="text-xl font-extrabold tracking-tight">
                  {authMode === 'login' ? 'Entrar' : 'Criar conta'}
                </h1>
                <p className="mt-1 text-sm text-white/55">
                  {authMode === 'login'
                    ? 'Acesse com seu e-mail e senha para continuar.'
                    : remote?.churchInvited
                      ? 'Crie sua conta para entrar na igreja.'
                      : 'Crie sua conta. Depois você escolhe criar um ministério ou entrar em um existente.'}
                </p>
                {remote?.churchInvited && (
                  <p role="status" className="mt-3 rounded-xl border border-teal-400/40 bg-teal-500/15 px-3 py-2 text-sm font-semibold text-teal-100">
                    Você recebeu um convite para responder por uma igreja. Depois de entrar, você vai direto para ela.
                    Já tem conta? Toque em “Entrar”.
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 rounded-xl bg-white/5 p-1 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => { setAuthMode('login'); setAuthError(null); }}
                  className={`rounded-lg py-2 ${authMode === 'login' ? 'bg-indigo-500 text-white' : 'text-white/50'}`}
                >
                  Entrar
                </button>
                <button
                  type="button"
                  onClick={() => { setAuthMode('register'); setAuthError(null); }}
                  className={`rounded-lg py-2 ${authMode === 'register' ? 'bg-indigo-500 text-white' : 'text-white/50'}`}
                >
                  Criar conta
                </button>
              </div>

              {remote?.signInWithGoogle && (
                <div className="space-y-3">
                  <GoogleButton
                    disabled={busy}
                    onClick={() => {
                      setAuthError(null);
                      setNotice(null);
                      void withBusy(async () => setAuthError(await remote.signInWithGoogle!()));
                    }}
                  >
                    {authMode === 'login' ? 'Entrar com Google' : 'Cadastrar com Google'}
                  </GoogleButton>
                  <p className="text-center text-[11px] font-semibold text-white/40">ou com e-mail e senha</p>
                </div>
              )}

              <form onSubmit={authMode === 'login' ? submitLogin : submitRegister} className="space-y-3">
                {authMode === 'register' && (
                  <div>
                    <label className="mb-1 block text-xs font-bold text-white/70">Nome completo</label>
                    <input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Como você quer ser chamado"
                      className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-sm text-white placeholder:text-white/25 focus:border-indigo-400 focus:outline-none"
                    />
                  </div>
                )}
                <div>
                  <label className="mb-1 block text-xs font-bold text-white/70">E-mail</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="seu.email@igreja.com"
                    className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-sm text-white placeholder:text-white/25 focus:border-indigo-400 focus:outline-none"
                  />
                </div>
                {authMode === 'register' && (
                  <div>
                    <label className="mb-1 block text-xs font-bold text-white/70">WhatsApp (opcional)</label>
                    <input
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+55 11 9...."
                      className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-sm text-white placeholder:text-white/25 focus:border-indigo-400 focus:outline-none"
                    />
                  </div>
                )}
                <div>
                  <label className="mb-1 block text-xs font-bold text-white/70">Senha</label>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={authMode === 'register' ? `Mínimo ${minPassword} caracteres` : 'Sua senha'}
                    className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-sm text-white placeholder:text-white/25 focus:border-indigo-400 focus:outline-none"
                  />
                </div>

                {remote && authMode === 'register' && (
                  <TermsCheckbox checked={acceptedTerms} onChange={setAcceptedTerms} />
                )}

                {authError && <p role="alert" className="text-xs font-semibold text-rose-300">{authError}</p>}

                <button
                  type="submit"
                  disabled={busy}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-indigo-500 py-3 text-sm font-bold text-white shadow-lg shadow-indigo-900/40 transition hover:bg-indigo-400"
                >
                  {authMode === 'login' ? <LogIn className="h-4 w-4" /> : <UserPlus className="h-4 w-4" />}
                  {authMode === 'login' ? 'Entrar' : 'Criar conta e continuar'}
                  <ArrowRight className="h-4 w-4" />
                </button>
              </form>
              {notice && <p role="status" className="text-xs font-semibold text-amber-300">{notice}</p>}
              {remote && authMode === 'login' && (
                <button
                  type="button"
                  onClick={() => { setAuthError(null); setNotice(null); setStep('forgot'); }}
                  className="w-full text-center text-xs font-semibold text-white/50 hover:text-white"
                >
                  Esqueci a senha
                </button>
              )}
            </div>
          )}

          {remote && (step === 'confirm' || step === 'forgot' || step === 'newPassword') && (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                setAuthError(null);
                setNotice(null);
                void withBusy(async () => {
                  if (step === 'newPassword') {
                    if (password.length < minPassword) {
                      setAuthError(`Use pelo menos ${minPassword} caracteres.`);
                      return;
                    }
                    setAuthError(await remote.setPassword(password));
                    return;
                  }
                  const error = step === 'confirm'
                    ? await remote.resendConfirmation(email.trim())
                    : await remote.requestReset(email.trim());
                  setAuthError(error);
                  if (!error) {
                    setNotice(step === 'confirm'
                      ? 'E-mail reenviado.'
                      : 'Se houver conta com este e-mail, o link para trocar a senha foi enviado.');
                  }
                });
              }}
            >
              <h1 className="text-xl font-extrabold tracking-tight">
                {step === 'confirm' ? 'Confirme seu e-mail' : step === 'forgot' ? 'Recuperar senha' : 'Nova senha'}
              </h1>
              {step === 'confirm' && (
                <p className="text-sm text-white/55">
                  Abra o link enviado para <strong className="break-all">{email}</strong> e depois volte para entrar.
                </p>
              )}
              {step !== 'confirm' && (
                <input
                  required
                  type={step === 'forgot' ? 'email' : 'password'}
                  aria-label={step === 'forgot' ? 'E-mail' : 'Nova senha'}
                  placeholder={step === 'forgot' ? 'seu.email@igreja.com' : `Mínimo ${minPassword} caracteres`}
                  value={step === 'forgot' ? email : password}
                  onChange={(e) => (step === 'forgot' ? setEmail : setPassword)(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-sm text-white placeholder:text-white/25 focus:border-indigo-400 focus:outline-none"
                />
              )}
              {authError && <p role="alert" className="text-xs font-semibold text-rose-300">{authError}</p>}
              {notice && <p role="status" className="text-xs font-semibold text-emerald-300">{notice}</p>}
              <button
                type="submit"
                disabled={busy}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-indigo-500 py-3 text-sm font-bold text-white disabled:opacity-60"
              >
                {step === 'confirm' ? 'Reenviar e-mail' : step === 'forgot' ? 'Enviar link' : 'Salvar nova senha'}
              </button>
              {step !== 'newPassword' && (
                <button
                  type="button"
                  onClick={() => { setAuthError(null); setNotice(null); setAuthMode('login'); setStep('login'); }}
                  className="w-full text-center text-xs font-semibold text-white/50 hover:text-white"
                >
                  Voltar para entrar
                </button>
              )}
            </form>
          )}

          {step === 'choice' && currentUser && (
            <div className="space-y-5">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-amber-300/90">Olá, {currentUser.name.split(' ')[0]}</p>
                <h1 className="mt-1 text-xl font-extrabold tracking-tight">O que você deseja fazer?</h1>
                <p className="mt-1 text-sm text-white/55">
                  Crie um ministério novo ou entre em um grupo com o código do líder.
                </p>
              </div>

              {remote?.notice && <p role="alert" className="text-xs font-semibold text-amber-300">{remote.notice}</p>}
              {remote?.ministries.map((ministry) => (
                <div key={ministry.id} className="flex items-center gap-2 rounded-2xl border border-indigo-400/40 bg-indigo-500/10 p-2">
                  <button
                    type="button"
                    onClick={() => remote.selectMinistry(ministry.id)}
                    className="min-w-0 flex-1 p-2 text-left"
                  >
                    <p className="truncate text-sm font-bold">{ministry.name}</p>
                    {ministry.churchName && <p className="truncate text-xs text-white/50">{ministry.churchName}</p>}
                  </button>
                  <button
                    type="button"
                    onClick={() => remote.leaveMinistry(ministry.id)}
                    className="shrink-0 px-2 py-2 text-xs font-semibold text-white/40 hover:text-rose-300"
                  >
                    Sair
                  </button>
                </div>
              ))}

              <button
                type="button"
                onClick={() => { setCreateError(null); setAsChurch(false); setStep('create'); }}
                className="flex w-full items-start gap-3 rounded-2xl border border-white/10 bg-white/5 p-4 text-left transition hover:border-indigo-400/50 hover:bg-indigo-500/10"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-500/20 text-indigo-200">
                  <PlusCircle className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-bold">Criar um ministério</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-white/50">
                    Você vira administrador e recebe um código para convidar a equipe.
                  </p>
                </div>
              </button>

              {remote?.churches && (
                <button
                  type="button"
                  onClick={() => { setCreateError(null); setAsChurch(true); setNewMinistry(false); setStep('create'); }}
                  className="flex w-full items-start gap-3 rounded-2xl border border-white/10 bg-white/5 p-4 text-left transition hover:border-indigo-400/50 hover:bg-indigo-500/10"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-500/20 text-violet-200">
                    <Church className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-sm font-bold">Criar uma igreja</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-white/50">
                      A igreja reúne os ministérios. Você fica responsável por ela.
                    </p>
                  </div>
                </button>
              )}

              <button
                type="button"
                onClick={() => { setCodeError(null); setStep('join'); }}
                className="flex w-full items-start gap-3 rounded-2xl border border-white/10 bg-white/5 p-4 text-left transition hover:border-amber-400/40 hover:bg-amber-400/5"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-400/15 text-amber-300">
                  <Users className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-bold">Entrar em um existente</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-white/50">
                    Use o código único enviado pelo líder ou administrador.
                  </p>
                </div>
              </button>

              {remote?.openMyChurch && (
                <button
                  type="button"
                  onClick={remote.openMyChurch}
                  className="flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl border border-white/10 text-xs font-bold text-white/80 hover:bg-white/10"
                >
                  <Church className="h-4 w-4" /> Visão da igreja
                </button>
              )}

              {remote?.openChurchInvite && (
                <button
                  type="button"
                  onClick={remote.openChurchInvite}
                  className="min-h-11 w-full text-center text-xs font-semibold text-white/60 underline hover:text-white"
                >
                  Tenho um convite de responsável por igreja
                </button>
              )}

              <button
                type="button"
                onClick={onLogout}
                className="w-full text-center text-xs font-semibold text-white/35 hover:text-white/70"
              >
                Sair da conta
              </button>
              {remote && (
                <button
                  type="button"
                  onClick={remote.deleteAccount}
                  className="w-full text-center text-xs font-semibold text-white/35 hover:text-rose-300"
                >
                  Excluir minha conta
                </button>
              )}
            </div>
          )}

          {step === 'create' && (
            <form onSubmit={submitCreate} className="space-y-5">
              <button
                type="button"
                onClick={() => setStep('choice')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-white/50 hover:text-white"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Voltar
              </button>
              <div>
                <h1 className="text-xl font-extrabold tracking-tight">{asChurch ? 'Nova igreja' : say(type, 'Novo ministério')}</h1>
                <p className="mt-1 text-sm text-white/55">
                  {asChurch
                    ? 'Você fica responsável pela igreja e administra um ministério dentro dela. Administradores e membros da igreja podem ver, sem alterar, escalas, repertório, equipe (sem contatos), indisponibilidades e faltas.'
                    : 'Esses dados aparecem para a equipe e no convite de entrada.'}
                </p>
              </div>
              {asChurch && (
                <div>
                  <label htmlFor="church-name" className="mb-1 block text-xs font-bold text-white/70">Nome da igreja</label>
                  <input
                    id="church-name"
                    value={churchName}
                    onChange={(e) => setChurchName(e.target.value)}
                    maxLength={120}
                    placeholder="Ex: Igreja Batista Central"
                    className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-sm text-white placeholder:text-white/25 focus:border-indigo-400 focus:outline-none"
                  />
                </div>
              )}
              {asChurch && remote?.churchCandidate && (
                <fieldset className="space-y-1.5">
                  <legend className="mb-1 text-xs font-bold text-white/70">Primeiro ministério</legend>
                  {[
                    { value: false, label: `Usar o atual: ${remote.churchCandidate.name}` },
                    { value: true, label: 'Criar um novo' },
                  ].map((option) => (
                    <label
                      key={option.label}
                      className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold ${
                        newMinistry === option.value ? 'border-indigo-400 bg-indigo-500/20 text-white' : 'border-white/10 bg-white/5 text-white/70'
                      }`}
                    >
                      <input
                        type="radio"
                        name="church-ministry"
                        checked={newMinistry === option.value}
                        onChange={() => { setNewMinistry(option.value); setCreateError(null); }}
                        className="h-4 w-4 shrink-0 accent-indigo-500"
                      />
                      <span className="min-w-0 break-words">{option.label}</span>
                    </label>
                  ))}
                </fieldset>
              )}
              {!existing && (<>
              {canChooseType && (
                <fieldset>
                  <legend className="mb-1 text-xs font-bold text-white/70">{say(type, 'Tipo do ministério')}</legend>
                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                    {MINISTRY_TYPES.map((t) => (
                      <label
                        key={t.id}
                        className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3 text-xs font-bold ${
                          type === t.id ? 'border-indigo-400 bg-indigo-500/20 text-white' : 'border-white/10 bg-white/5 text-white/70'
                        }`}
                      >
                        <input
                          type="radio"
                          name="ministry-type"
                          checked={type === t.id}
                          onChange={() => setType(t.id)}
                          className="h-4 w-4 accent-indigo-500"
                        />
                        {t.label}
                      </label>
                    ))}
                  </div>
                  <p className="mt-1 text-[11px] text-white/50">{typeInfo(type).hint}</p>
                </fieldset>
              )}
              <div>
                <label className="mb-1 block text-xs font-bold text-white/70">{say(type, 'Nome do ministério')}</label>
                <input
                  value={ministryName}
                  onChange={(e) => setMinistryName(e.target.value)}
                  placeholder={typeInfo(type).example}
                  className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-sm text-white placeholder:text-white/25 focus:border-indigo-400 focus:outline-none"
                />
              </div>
              {!asChurch && (
                <div>
                  <label className="mb-1 block text-xs font-bold text-white/70">Igreja / congregação (opcional)</label>
                  <input
                    value={churchName}
                    onChange={(e) => setChurchName(e.target.value)}
                    placeholder="Ex: Igreja Batista Central"
                    className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-sm text-white placeholder:text-white/25 focus:border-indigo-400 focus:outline-none"
                  />
                </div>
              )}
              <div>
                <label className="mb-1 block text-xs font-bold text-white/70">Cidade (opcional)</label>
                <input
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Ex: São Paulo, SP"
                  className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-sm text-white placeholder:text-white/25 focus:border-indigo-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-white/70">Imagem do grupo (opcional)</label>
                <div className="flex items-center gap-3">
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white/10 ring-1 ring-white/10">
                    {logoUrl ? (
                      <img src={logoUrl} alt="" className="h-full w-full object-cover" />
                    ) : (
                      type === 'music' ? <Music2 className="h-6 w-6 text-white/50" /> : <Users className="h-6 w-6 text-white/50" />
                    )}
                  </div>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-white/80 hover:bg-white/10">
                    <ImagePlus className="h-3.5 w-3.5" />
                    {logoUrl ? 'Trocar imagem' : 'Enviar imagem'}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file) return;
                        try {
                          setLogoUrl(await compressImageFile(file));
                          setLogoError(null);
                        } catch (err) {
                          setLogoError(err instanceof Error ? err.message : 'Não foi possível usar esta imagem.');
                        }
                      }}
                    />
                  </label>
                </div>
                {logoError && <p className="mt-1.5 text-xs font-semibold text-rose-300">{logoError}</p>}
              </div>
              </>)}
              {createError && <p className="text-xs font-semibold text-rose-300">{createError}</p>}
              <button
                type="submit"
                  disabled={busy}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-indigo-500 py-3 text-sm font-bold text-white shadow-lg shadow-indigo-900/40 transition hover:bg-indigo-400"
              >
                {asChurch ? 'Criar igreja' : say(type, 'Criar ministério')}
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          )}

          {step === 'join' && (
            <form onSubmit={submitJoin} className="space-y-5">
              <button
                type="button"
                onClick={() => setStep('choice')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-white/50 hover:text-white"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Voltar
              </button>
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-400/15 text-amber-300">
                  <KeyRound className="h-5 w-5" />
                </div>
                <div>
                  <h1 className="text-xl font-extrabold tracking-tight">Código do grupo</h1>
                  <p className="mt-1 text-sm leading-relaxed text-white/55">
                    Digite o código que o líder enviou. A função na equipe é definida depois por ele.
                  </p>
                </div>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-white/40">
                  Código do ministério
                </label>
                <input
                  autoFocus
                  value={code}
                  onChange={(e) => {
                    setCode(normalizeInviteCode(e.target.value).slice(0, 12));
                    setCodeError(null);
                  }}
                  placeholder={remote ? 'ABCD2345' : 'ABC123'}
                  className="w-full rounded-2xl border border-white/10 bg-white/5 px-4 py-3.5 text-center font-mono text-2xl font-black tracking-[0.28em] text-white placeholder:text-white/20 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                  autoComplete="off"
                  spellCheck={false}
                />
                {codeError && <p className="mt-2 text-xs font-semibold text-rose-300">{codeError}</p>}
              </div>
              <button
                type="submit"
                  disabled={busy}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-indigo-500 py-3 text-sm font-bold text-white shadow-lg shadow-indigo-900/40 transition hover:bg-indigo-400"
              >
                Entrar no ministério
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          )}
        </div>
        <nav className="mt-5 flex flex-wrap justify-center gap-x-4 gap-y-2 text-xs font-semibold text-white/50">
          <a className="hover:text-white" href="/planos">Recursos e planos</a>
          <a className="hover:text-white" href="/termos">Termos de uso</a>
          <a className="hover:text-white" href="/privacidade">Privacidade</a>
        </nav>
      </div>
    </div>
  );
};
