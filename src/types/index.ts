export type UserRole = 'ADMIN' | 'TEAM_LEADER' | 'MUSICIAN';

export type AppTab = 'home' | 'schedules' | 'songs' | 'musicians' | 'notifications';

export type InstrumentType = 
  | 'Vocal Líder'
  | 'Backing Vocal'
  | 'Violão'
  | 'Guitarra'
  | 'Teclado / Piano'
  | 'Baixo'
  | 'Bateria'
  | 'Percussão'
  | 'Saxofone'
  | 'Mesa de Som (Áudio)'
  | 'Transmissão / Live'
  | 'Projeção / Mídia'
  | 'Violino'
  | 'Flauta'
  | 'Trompete'
  | 'Iluminação'
  | 'Fotografia'
  | 'Vídeo'
  | 'Ministro'
  | 'Líder'
  | 'Pastor'
  | 'Coordenador Musical'
  | 'Diretor'
  | 'Ator/Atriz'
  | 'Roteiro'
  | 'Figurino'
  | 'Cenário'
  | 'Sonoplastia'
  | 'Redes Sociais'
  | 'Coreógrafo'
  | 'Dançarino(a)'
  | 'Coordenador'
  | 'Apoio'
  | 'Recepção';

/** Tipo do ministério, escolhido na criação. */
export type MinistryType = 'music' | 'theater' | 'media' | 'dance' | 'other';

/** Só na dança: apresentação leva músicas; culto não precisa. */
export type EventPurpose = 'service' | 'presentation';

export type AttendanceStatus = 'PENDING' | 'CONFIRMED' | 'DECLINED';

export type DayOfWeek = 'DOMINGO_MANHA' | 'DOMINGO_NOITE' | 'TERCA' | 'QUARTA' | 'QUINTA' | 'SEXTA' | 'SABADO';

export interface AvailabilitySchedule {
  day: DayOfWeek;
  available: boolean;
  notes?: string;
}

export interface User {
  id: string;
  name: string;
  email: string;
  phone: string;
  avatarUrl?: string;
  role: UserRole;
  organizationId: string | null;
  instruments: InstrumentType[];
  /** Sem uso nas telas e na escala; fica para não perder o que já está gravado. */
  weeklyAvailability: AvailabilitySchedule[];
  blockedDates: string[]; // ISO date strings YYYY-MM-DD
  createdAt: string;
  /** Na nuvem: falso para quem foi cadastrado pelo líder e ainda não criou conta. */
  hasAccount?: boolean;
  /** Conta excluída: fica só no histórico, fora das listas. */
  removedAt?: string;
  /** Motivo de cada data bloqueada: só chega para a liderança e a própria pessoa. */
  blockedReasons?: Record<string, string>;
  /** Aniversário: só dia e mês, informado pela própria pessoa. */
  birthday?: Birthday;
  /** Foto de perfil: link temporário (nuvem) ou imagem embutida (modo local). */
  photoUrl?: string;
}

export interface Birthday {
  day: number;
  month: number;
}

/** Aviso curto da liderança para o grupo. */
export interface Notice {
  id: string;
  body: string;
  authorId?: string;
  createdAt: string;
}

export interface Organization {
  id: string;
  name: string;
  churchName?: string;
  city: string;
  logoUrl?: string;
  leadersCount: number;
  musiciansCount: number;
  /** Código único que o líder envia para a equipe entrar no ministério. */
  inviteCode: string;
  inviteCodeUpdatedAt: string;
  /** Fuso da igreja (na nuvem). */
  timeZone?: string;
  /** Sem valor, é de música. */
  type?: MinistryType;
}

export interface Song {
  id: string;
  title: string;
  artist: string;
  defaultKey: string;
  bpm?: number;
  timeSignature?: string;
  cifraClubUrl?: string;
  youtubeUrl?: string;
  spotifyUrl?: string;
  tags: string[];
  technicalNotes?: string;
  /** Capa do álbum, só do CDN de imagens do Spotify. */
  coverUrl?: string;
  durationSeconds?: number;
  organizationId: string;
  /** Na nuvem, excluir do repertório é arquivar. */
  archivedAt?: string;
  updatedAt: string;
}

export interface SetlistSong {
  id: string;
  songId: string;
  song: Song;
  assignedKey: string;
  leadSingerId?: string;
  order: number;
  customNotes?: string;
}

export interface ScheduleMember {
  id: string;
  userId: string;
  user: User;
  instrument: InstrumentType;
  status: AttendanceStatus;
  declineReason?: string;
  token: string; // Token único para RSVP direto sem login via e-mail Resend
  notifiedAt?: string;
  respondedAt?: string;
  /** Falta registrada pela liderança (não veio e não avisou). */
  noShowAt?: string;
  /** A liderança mudou a função depois da resposta; vale até a pessoa responder de novo. */
  previousInstrument?: InstrumentType;
  /** Há link de confirmação gerado (só na nuvem). */
  linkedAt?: string;
}

export interface AvailabilityPeriod {
  id: string;
  title: string;
  startsOn: string;
  endsOn: string;
  closesAt?: string;
  closedAt?: string;
}

export type SubstitutionStatus = 'PENDING' | 'ACCEPTED' | 'APPROVED' | 'REJECTED' | 'DECLINED' | 'CANCELLED';

export interface Substitution {
  id: string;
  eventId: string;
  eventMemberId: string;
  requesterId: string;
  substituteId: string;
  instrument: string;
  status: SubstitutionStatus;
  /** Só chega para a liderança e para quem pediu. */
  reason?: string;
  createdAt: string;
}

export interface WorshipEvent {
  id: string;
  organizationId: string;
  title: string;
  description?: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  endTime?: string;
  location: string;
  leaderId: string;
  leaderName: string;
  status: 'DRAFT' | 'PUBLISHED' | 'COMPLETED';
  members: ScheduleMember[];
  setlist: SetlistSong[];
  /** Ensaio (opcional). Vazio = sem ensaio; ausente na nuvem = banco sem a migração 001600. */
  rehearsalDate?: string;
  rehearsalTime?: string;
  rehearsalLocation?: string;
  generalNotes?: string;
  /** Sem valor, é de culto. */
  purpose?: EventPurpose;
  createdAt: string;
}

export interface EmailNotificationLog {
  id: string;
  eventId: string;
  eventTitle: string;
  recipientEmail: string;
  recipientName: string;
  type: 'SCHEDULE_INVITE' | 'SUBSTITUTION_ALERT' | 'CONFIRMATION_RECEIPT';
  /** SIMULATED e DISABLED: nenhum e-mail saiu. */
  status: 'SENT' | 'FAILED' | 'SIMULATED' | 'DISABLED' | 'QUEUED';
  sentAt: string;
  resendId?: string;
  subject: string;
  htmlPreview: string;
}
