import type {
  AttendanceStatus,
  AvailabilitySchedule,
  DayOfWeek,
  MinistryType,
  Notice,
  Organization,
  Song,
  Substitution,
  User,
  UserRole,
  WorshipEvent,
} from '../types';
import { uuid } from '../services/ids';
import { safeCoverUrl } from '../services/songMedia';
import {
  diffEvent,
  diffMember,
  eventColumns,
  rosterColumns,
  setlistColumns,
  setlistOrderChange,
  type ListDiff,
} from './diff';
import { supabase } from './supabase';
import { groupsMissing } from '../services/photo';
import type { Permission, Permissions } from '../services/permissions';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = any;

export interface Membership {
  memberId: string;
  role: UserRole;
  organizationId: string;
  organizationName: string;
  churchName?: string;
  /** Nome da igreja da qual o ministério faz parte (migração 002200). */
  church?: string;
  /** Sem a migração 001200 a coluna não existe. */
  type?: MinistryType;
}

export interface OrgData {
  org: Organization;
  users: User[];
  /** Inclui as arquivadas, que ainda aparecem nas escalas antigas. */
  songs: Song[];
  events: WorshipEvent[];
  substitutions: Substitution[];
  /** Permissões de músicas; null sem a migração 002800. */
  permissions: Permissions;
  /** A migração 001100 rodou: o cadastro aceita as funções novas. */
  extraFunctions: boolean;
  /** A migração 001600 rodou: a escala tem ensaio. */
  rehearsal: boolean;
  /** A migração 001300 rodou: avisos, aniversários e fotos. */
  extras: boolean;
  notices: Notice[];
}

const db = () => supabase!;

async function run<T = Row[]>(query: PromiseLike<{ data: unknown; error: unknown }>): Promise<T> {
  const { data, error } = await query;
  if (error) throw error;
  return data as T;
}

/** As regras de acesso ignoram a linha sem dar erro: zero linhas também é recusa. */
async function mustAffect(query: PromiseLike<{ data: unknown; error: unknown }>) {
  const rows = await run(query);
  if (!rows?.length) throw { code: 'not_saved' };
}

/** A API devolve no máximo 1000 linhas por vez. */
async function all(table: string, orgId: string, columns: string, order: string[]): Promise<Row[]> {
  const rows: Row[] = [];
  for (let from = 0; ; from += 1000) {
    let query = db().from(table).select(columns).eq('organization_id', orgId);
    for (const column of order) query = query.order(column);
    const page = await run(query.range(from, from + 999));
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}

export async function loadMemberships(userId: string): Promise<Membership[]> {
  const rows = await run(
    db()
      .from('members')
      .select('id, role, organization_id, organizations(*)')
      .eq('user_id', userId)
      .order('created_at'),
  );
  // Sem a migração 002200 a coluna church_id não existe e nada é consultado. Uma consulta por igreja.
  const churches = new Map<string, Promise<string | undefined>>();
  for (const { organization_id, organizations } of rows) {
    const id = organizations.church_id;
    if (id && !churches.has(id)) {
      churches.set(
        id,
        organizationChurch(organization_id).then(
          (church) => church?.name,
          () => undefined,
        ),
      );
    }
  }
  const names = new Map(await Promise.all([...churches].map(async ([id, name]) => [id, await name] as const)));
  return rows.map((row) => ({
    church: names.get(row.organizations.church_id),
    memberId: row.id,
    role: row.role,
    organizationId: row.organization_id,
    organizationName: row.organizations.name,
    churchName: row.organizations.church_name ?? undefined,
    type: row.organizations.type ?? undefined,
  }));
}

const DEFAULT_DAYS: DayOfWeek[] = ['DOMINGO_MANHA', 'DOMINGO_NOITE', 'QUARTA', 'SABADO'];
const DAY_ORDER: DayOfWeek[] = ['DOMINGO_MANHA', 'DOMINGO_NOITE', 'TERCA', 'QUARTA', 'QUINTA', 'SEXTA', 'SABADO'];

function toSong(row: Row): Song {
  return {
    id: row.id,
    organizationId: row.organization_id,
    title: row.title,
    artist: row.artist,
    defaultKey: row.default_key,
    bpm: row.bpm ?? undefined,
    timeSignature: row.time_signature ?? undefined,
    cifraClubUrl: row.cifra_club_url ?? undefined,
    youtubeUrl: row.youtube_url ?? undefined,
    spotifyUrl: row.spotify_url ?? undefined,
    tags: row.tags,
    technicalNotes: row.technical_notes ?? undefined,
    // Antes da migração 000900 estas colunas não existem.
    coverUrl: safeCoverUrl(row.cover_url),
    durationSeconds: row.duration_seconds ?? undefined,
    archivedAt: row.archived_at ?? undefined,
    updatedAt: row.updated_at,
  };
}

function songColumns(song: Song) {
  return {
    title: song.title,
    artist: song.artist,
    default_key: song.defaultKey,
    bpm: song.bpm ?? null,
    time_signature: song.timeSignature ?? null,
    cifra_club_url: song.cifraClubUrl ?? null,
    youtube_url: song.youtubeUrl ?? null,
    spotify_url: song.spotifyUrl ?? null,
    tags: song.tags,
    technical_notes: song.technicalNotes ?? null,
  };
}

const PHOTOS = 'member-photos';
/** Validade curta: o link para de abrir pouco depois de a pessoa perder o acesso. */
const LINK_SECONDS = 900;
/** Reaproveita o link enquanto vale, para a foto não ser baixada de novo a cada atualização. */
const links = new Map<string, { url: string; until: number }>();

async function photoLinks(paths: string[]): Promise<Map<string, string>> {
  const now = Date.now();
  const missing = paths.filter((path) => (links.get(path)?.until ?? 0) - now < 180_000);
  if (missing.length) {
    const { data } = await db().storage.from(PHOTOS).createSignedUrls(missing, LINK_SECONDS);
    for (const item of data ?? []) {
      if (item.signedUrl && item.path) links.set(item.path, { url: item.signedUrl, until: now + LINK_SECONDS * 1000 });
    }
  }
  return new Map(paths.filter((path) => links.has(path)).map((path) => [path, links.get(path)!.url]));
}

/** Sem a tabela da migração 002800 devolve null. O músico só recebe a própria linha. */
async function loadPermissions(orgId: string): Promise<Permissions> {
  const { data, error } = await db()
    .from('member_permissions')
    .select('member_id,can_edit_songs,can_edit_setlist')
    .eq('organization_id', orgId);
  if (error?.code === 'PGRST205' || error?.code === '42P01') return null;
  if (error) throw error;
  return Object.fromEntries(
    (data ?? []).map((row) => [row.member_id, { songs: row.can_edit_songs, setlist: row.can_edit_setlist }]),
  );
}

export const setPermissions = (memberId: string, next: Permission) =>
  run(db().rpc('set_member_permissions', { p_member_id: memberId, p_songs: next.songs, p_setlist: next.setlist }));

/** Avisos, aniversários e fotos. Sem a migração 001300, nada disso existe. */
async function loadExtras(orgId: string) {
  const extras = (await db().rpc('has_group_extras')).data === true;
  if (!extras) return { extras, notices: [] as Notice[], birthdays: new Map(), photos: new Map<string, string>() };
  const [noticeRows, birthdayRows, photoRows] = await Promise.all([
    all('notices', orgId, '*', ['created_at', 'id']),
    all('member_birthdays', orgId, 'member_id, day, month', ['member_id']),
    all('member_photos', orgId, 'member_id, path', ['member_id']),
  ]);
  const urls = await photoLinks(photoRows.map((p) => p.path));
  return {
    extras,
    notices: noticeRows
      .map((n): Notice => ({ id: n.id, body: n.body, authorId: n.author_member_id ?? undefined, createdAt: n.created_at }))
      .reverse(),
    birthdays: new Map(birthdayRows.map((b) => [b.member_id, { day: b.day, month: b.month }])),
    photos: new Map<string, string>(photoRows.filter((p) => urls.has(p.path)).map((p) => [p.member_id, urls.get(p.path)!])),
  };
}

export async function loadOrg(orgId: string): Promise<OrgData | null> {
  const orgRow = await run<Row>(db().from('organizations').select('*').eq('id', orgId).maybeSingle());
  if (!orgRow) return null;

  const [
    invites, members, songRows, eventRows, rosterRows, setlistRows, blocked, weekly,
    // Reservado: as regras do banco só devolvem o que a conta pode ler.
    rosterPrivate, blockedReasons, weeklyNotes, substitutionRows, substitutionReasons, extra, group,
    rehearsal, permissions,
  ] = await Promise.all([
    run(db().from('organization_invites').select('code, updated_at').eq('organization_id', orgId)),
    all('members', orgId, '*', ['name', 'id']),
    all('songs', orgId, '*', ['title', 'id']),
    all('events', orgId, '*', ['date', 'time', 'id']),
    all('event_members', orgId, '*', ['instrument', 'id']),
    all('setlist_songs', orgId, '*', ['position', 'id']),
    all('unavailability', orgId, 'id, member_id, date', ['date', 'id']),
    all('weekly_availability', orgId, 'member_id, day, available', ['member_id', 'day']),
    all('roster_private', orgId, '*', ['event_member_id']),
    all('unavailability_reasons', orgId, 'unavailability_id, reason', ['unavailability_id']),
    all('weekly_availability_notes', orgId, 'member_id, day, notes', ['member_id', 'day']),
    all('substitutions', orgId, '*', ['created_at', 'id']),
    all('substitution_reasons', orgId, 'substitution_id, reason', ['substitution_id']),
    // Sem a migração a função não existe e o erro vira "não".
    db().rpc('has_extra_functions').then(({ data }) => data === true),
    loadExtras(orgId),
    db().rpc('has_rehearsal').then(({ data }) => data === true),
    loadPermissions(orgId),
  ]);

  const reasonByBlock = new Map(blockedReasons.map((r) => [r.unavailability_id, r.reason]));
  const privateByLine = new Map(rosterPrivate.map((r) => [r.event_member_id, r]));
  const reasonBySubstitution = new Map(substitutionReasons.map((r) => [r.substitution_id, r.reason]));

  const users: User[] = members.map((row) => {
    const saved = new Map<DayOfWeek, AvailabilitySchedule>(
      weekly
        .filter((w) => w.member_id === row.id)
        .map((w) => [
          w.day,
          {
            day: w.day,
            available: w.available,
            notes: weeklyNotes.find((n) => n.member_id === row.id && n.day === w.day)?.notes,
          },
        ]),
    );
    return {
      id: row.id,
      name: row.name,
      email: row.email ?? '',
      phone: row.phone ?? '',
      avatarUrl: row.avatar_url ?? undefined,
      role: row.role,
      organizationId: row.organization_id,
      instruments: row.instruments,
      weeklyAvailability: DAY_ORDER.filter((day) => saved.has(day) || DEFAULT_DAYS.includes(day)).map(
        (day) => saved.get(day) ?? { day, available: true },
      ),
      blockedDates: blocked.filter((b) => b.member_id === row.id).map((b) => b.date),
      blockedReasons: Object.fromEntries(
        blocked
          .filter((b) => b.member_id === row.id && reasonByBlock.has(b.id))
          .map((b) => [b.date, reasonByBlock.get(b.id)]),
      ),
      createdAt: row.created_at,
      hasAccount: Boolean(row.user_id),
      removedAt: row.removed_at ?? undefined,
      birthday: group.birthdays.get(row.id),
      photoUrl: group.photos.get(row.id),
    };
  });

  const songs = songRows.map(toSong);
  const userById = new Map(users.map((u) => [u.id, u]));
  const songById = new Map(songs.map((s) => [s.id, s]));

  const events: WorshipEvent[] = eventRows.map((row) => ({
    id: row.id,
    organizationId: row.organization_id,
    title: row.title,
    description: row.description ?? undefined,
    date: row.date,
    time: row.time.slice(0, 5),
    endTime: row.end_time?.slice(0, 5) ?? undefined,
    location: row.location,
    leaderId: row.leader_member_id ?? '',
    leaderName: row.leader_name,
    status: row.status,
    generalNotes: row.general_notes ?? undefined,
    // Antes da migração 001200 a coluna não existe.
    purpose: row.purpose ?? undefined,
    // Antes da migração 001600 estas colunas não existem: ficam ausentes.
    ...(row.rehearsal_date !== undefined && {
      rehearsalDate: row.rehearsal_date ?? '',
      rehearsalTime: row.rehearsal_time?.slice(0, 5) ?? '',
      rehearsalLocation: row.rehearsal_location ?? '',
    }),
    createdAt: row.created_at,
    members: rosterRows
      .filter((m) => m.event_id === row.id && userById.has(m.member_id))
      .map((m) => ({
        id: m.id,
        userId: m.member_id,
        user: userById.get(m.member_id)!,
        instrument: m.instrument,
        status: m.status,
        declineReason: privateByLine.get(m.id)?.decline_reason ?? undefined,
        noShowAt: privateByLine.get(m.id)?.no_show_at ?? undefined,
        token: m.id,
        notifiedAt: m.notified_at ?? undefined,
        respondedAt: m.responded_at ?? undefined,
        // Antes da migração 001000 estas colunas não existem.
        previousInstrument: m.previous_instrument ?? undefined,
        linkedAt: m.linked_at ?? undefined,
      })),
    setlist: setlistRows
      .filter((s) => s.event_id === row.id && songById.has(s.song_id))
      .map((s) => ({
        id: s.id,
        songId: s.song_id,
        song: songById.get(s.song_id)!,
        assignedKey: s.assigned_key,
        leadSingerId: s.lead_singer_member_id ?? undefined,
        order: s.position,
        customNotes: s.custom_notes ?? undefined,
      })),
  }));

  return {
    org: {
      id: orgRow.id,
      name: orgRow.name,
      churchName: orgRow.church_name ?? undefined,
      city: orgRow.city,
      logoUrl: orgRow.logo_url ?? undefined,
      leadersCount: users.filter((u) => u.role !== 'MUSICIAN').length,
      musiciansCount: users.filter((u) => !u.removedAt).length,
      inviteCode: invites[0]?.code ?? '',
      inviteCodeUpdatedAt: invites[0]?.updated_at ?? '',
      timeZone: orgRow.time_zone,
      type: orgRow.type ?? undefined,
    },
    permissions,
    extraFunctions: extra,
    rehearsal,
    extras: group.extras,
    notices: group.notices,
    users,
    songs,
    events,
    substitutions: substitutionRows.map((s) => ({
      id: s.id,
      eventId: s.event_id,
      eventMemberId: s.event_member_id,
      requesterId: s.requester_member_id,
      substituteId: s.substitute_member_id ?? undefined,
      instrument: s.instrument,
      status: s.status,
      reason: reasonBySubstitution.get(s.id),
      createdAt: s.created_at,
    })),
  };
}

export async function updateOrg(org: Organization) {
  await mustAffect(
    db()
      .from('organizations')
      .update({
        name: org.name,
        church_name: org.churchName ?? null,
        city: org.city,
        logo_url: org.logoUrl ?? null,
      })
      .eq('id', org.id)
      .select('id'),
  );
}

/**
 * Grava com capa e duração. Se o banco ainda não recebeu a migração 000900,
 * grava o resto e devolve true quando algum dos dois ficou de fora.
 */
async function writeSong(song: Song, write: (columns: Record<string, unknown>) => Promise<void>): Promise<boolean> {
  const base = songColumns(song);
  try {
    await write({ ...base, cover_url: song.coverUrl ?? null, duration_seconds: song.durationSeconds ?? null });
    return false;
  } catch (error) {
    // PGRST204: a API não conhece a coluna.
    if ((error as { code?: string }).code !== 'PGRST204') throw error;
    await write(base);
    return Boolean(song.coverUrl || song.durationSeconds);
  }
}

export const insertSong = (song: Song) =>
  writeSong(song, (columns) =>
    mustAffect(
      db().from('songs').insert({ id: song.id, organization_id: song.organizationId, ...columns }).select('id'),
    ),
  );

export const updateSong = (song: Song) =>
  writeSong(song, (columns) => mustAffect(db().from('songs').update(columns).eq('id', song.id).select('id')));

export const archiveSong = (id: string) =>
  mustAffect(db().from('songs').update({ archived_at: new Date().toISOString() }).eq('id', id).select('id'));

/**
 * Pode ser repetido com o mesmo id: se a rede caiu no meio, a nova tentativa completa
 * o culto que ficou gravado, sem criar outro.
 */
export async function insertEvent(event: WorshipEvent) {
  const scope = { organization_id: event.organizationId };
  let retried = false;
  try {
    await mustAffect(db().from('events').insert({ id: event.id, ...scope, ...eventColumns(event) }).select('id'));
  } catch (error) {
    if ((error as { code?: string }).code !== '23505') throw error;
    retried = true;
    await mustAffect(db().from('events').update(eventColumns(event)).eq('id', event.id).select('id'));
  }
  try {
    let { members, setlist } = event;
    if (retried) {
      const key = (memberId: string, instrument: string) => `${memberId} ${instrument}`;
      const saved = await run(db().from('event_members').select('id, member_id, instrument').eq('event_id', event.id));
      const wanted = new Set(members.map((m) => key(m.userId, m.instrument)));
      for (const row of saved.filter((r) => !wanted.has(key(r.member_id, r.instrument)))) {
        await mustAffect(db().from('event_members').delete().eq('id', row.id).select('id'));
      }
      const present = new Set(saved.map((r) => key(r.member_id, r.instrument)));
      members = members.filter((m) => !present.has(key(m.userId, m.instrument)));
      const songs = await run(db().from('setlist_songs').select('id').eq('event_id', event.id));
      setlist = setlist.filter((item) => !songs.some((r) => r.id === item.id));
    }
    await insertRows(event, members, setlist);
  } catch (error) {
    // Não deixa uma escala pela metade (se a rede caiu, a nova tentativa completa).
    await db().from('events').delete().eq('id', event.id);
    throw error;
  }
}

async function insertRows(event: WorshipEvent, members: WorshipEvent['members'], setlist: WorshipEvent['setlist']) {
  const scope = { organization_id: event.organizationId, event_id: event.id };
  if (members.length) {
    await mustAffect(
      db()
        .from('event_members')
        .insert(members.map((m) => ({ id: m.id, ...scope, member_id: m.userId, ...rosterColumns(m) })))
        .select('id'),
    );
  }
  if (setlist.length) {
    await mustAffect(
      db()
        .from('setlist_songs')
        .insert(setlist.map((s) => ({ id: s.id, ...scope, song_id: s.songId, ...setlistColumns(s) })))
        .select('id'),
    );
  }
}

/**
 * Grava entrada, saída e ordem das músicas de uma vez. Devolve o que ainda falta gravar:
 * antes da migração 000900, tudo.
 */
async function saveSetlist(prev: WorshipEvent, next: WorshipEvent, changes: ListDiff<WorshipEvent['setlist'][number]>) {
  const order = setlistOrderChange(prev, next);
  if (!order) return changes;
  const { error } = await db().rpc('save_setlist', {
    p_event_id: next.id,
    p_expected: order.expected,
    p_order: order.order,
    p_new: order.added,
  });
  // PGRST202: a API não conhece a função.
  if (error?.code === 'PGRST202') return changes;
  if (error) throw error;
  return {
    added: [],
    removed: [],
    changed: changes.changed
      .map(({ id, patch: { position: _position, ...patch } }) => ({ id, patch }))
      .filter((item) => Object.keys(item.patch).length),
  };
}

export async function saveEventChanges(prev: WorshipEvent, next: WorshipEvent) {
  const changes = diffEvent(prev, next);
  // Primeiro a ordem: se a lista mudou em outro aparelho, nada desta edição é gravado.
  const setlist = await saveSetlist(prev, next, changes.setlist);
  if (changes.event) {
    await mustAffect(db().from('events').update(changes.event).eq('id', next.id).select('id'));
  }
  for (const [table, list] of [
    ['event_members', changes.members],
    ['setlist_songs', setlist],
  ] as const) {
    for (const item of list.removed) {
      await mustAffect(db().from(table).delete().eq('id', item.id).select('id'));
    }
    for (const item of list.changed) {
      await mustAffect(db().from(table).update(item.patch).eq('id', item.id).select('id'));
    }
  }
  await insertRows(next, changes.members.added, setlist.added);
}

export const deleteEvent = (id: string) => mustAffect(db().from('events').delete().eq('id', id).select('id'));

export async function insertMember(user: User) {
  await mustAffect(
    db()
      .from('members')
      .insert({
        id: user.id,
        organization_id: user.organizationId,
        name: user.name.trim(),
        email: user.email.trim().toLowerCase() || null,
        phone: user.phone || null,
        instruments: user.instruments,
      })
      .select('id'),
  );
  if (user.weeklyAvailability.length) {
    await mustAffect(
      db()
        .from('weekly_availability')
        .insert(
          user.weeklyAvailability.map((slot) => ({
            organization_id: user.organizationId,
            member_id: user.id,
            day: slot.day,
            available: slot.available,
          })),
        )
        .select('day'),
    );
  }
}

export async function saveMemberChanges(prev: User, next: User) {
  const changes = diffMember(prev, next);
  const scope = { organization_id: next.organizationId, member_id: next.id };
  if (changes.profile) {
    await mustAffect(db().from('members').update(changes.profile).eq('id', next.id).select('id'));
  }
  for (const slot of changes.days) {
    const value = { available: slot.available, notes: slot.notes ?? null };
    // Sem upsert: a permissão de alterar não inclui as colunas-chave.
    const updated = await run(
      db().from('weekly_availability').update(value).eq('member_id', next.id).eq('day', slot.day).select('day'),
    );
    if (!updated.length) {
      await mustAffect(db().from('weekly_availability').insert({ ...scope, day: slot.day, ...value }).select('day'));
    }
  }
  // Um comando só para cada lado: um período entra (ou sai) inteiro ou nada muda.
  if (changes.blocked.length) {
    const rows = changes.blocked.map((date) => ({ ...scope, date, reason: next.blockedReasons?.[date]?.trim() || null }));
    await mustAffect(db().from('unavailability').insert(rows).select('id'));
  }
  if (changes.unblocked.length) {
    await mustAffect(db().from('unavailability').delete().eq('member_id', next.id).in('date', changes.unblocked).select('id'));
  }
}

export const deleteMember = (id: string) => mustAffect(db().from('members').delete().eq('id', id).select('id'));

export async function setRole(memberId: string, role: UserRole) {
  await run(db().rpc('set_member_role', { p_member_id: memberId, p_role: role }));
}

export async function respond(eventMemberId: string, status: 'CONFIRMED' | 'DECLINED', reason?: string) {
  await run(
    db().rpc('respond_to_event', { p_event_member_id: eventMemberId, p_status: status, p_reason: reason ?? null }),
  );
}

export async function regenerateCode(orgId: string): Promise<string> {
  return run<string>(db().rpc('regenerate_invite_code', { p_organization_id: orgId }));
}

export async function createOrganization(input: {
  name: string;
  churchName?: string;
  city: string;
  memberName?: string;
  phone?: string;
  type?: MinistryType;
}): Promise<string> {
  const args = {
    p_name: input.name,
    p_church_name: input.churchName ?? null,
    p_city: input.city,
    p_member_name: input.memberName ?? null,
    p_phone: input.phone ?? null,
  };
  // Música é o padrão do banco: continua pela função de sempre, com ou sem a migração 001200.
  if (!input.type || input.type === 'music') return run<string>(db().rpc('create_organization', args));
  return run<string>(db().rpc('create_ministry', { ...args, p_type: input.type }));
}

/** Sem a migração 001200 a função não existe e a resposta é "não". */
export const hasMinistryTypes = async () => (await db().rpc('has_ministry_types')).data === true;

export async function setMinistryType(orgId: string, type: MinistryType) {
  await run(db().rpc('set_ministry_type', { p_organization_id: orgId, p_type: type }));
}

export async function joinOrganization(code: string, phone?: string) {
  return run<{ ok: boolean; error?: string; organization_id?: string }>(
    db().rpc('join_organization', { p_code: code, p_phone: phone ?? null }),
  );
}

export async function leaveOrganization(orgId: string) {
  await run(db().rpc('leave_organization', { p_organization_id: orgId }));
}

// ---------------------------------------------------------------- Fase 2

export const unpublishEvent = (id: string) => run(db().rpc('unpublish_event', { p_event_id: id }));

export const createRsvpLink = (eventMemberId: string) =>
  run<string>(db().rpc('create_rsvp_link', { p_event_member_id: eventMemberId }));

export const revokeRsvpLinks = (eventMemberId: string) =>
  run(db().rpc('revoke_rsvp_links', { p_event_member_id: eventMemberId }));

export const setNoShow = (eventMemberId: string, noShow: boolean) =>
  run(db().rpc('set_no_show', { p_event_member_id: eventMemberId, p_no_show: noShow }));

export const requestSubstitution = (eventMemberId: string, reason: string) =>
  run<string>(
    db().rpc('request_substitution', {
      p_event_member_id: eventMemberId,
      p_substitute_member_id: null,
      p_reason: reason || null,
    }),
  );

export const assignSubstitution = (id: string, memberId: string) =>
  run(db().rpc('assign_substitution', { p_substitution_id: id, p_member_id: memberId }));

export const respondSubstitution = (id: string, accept: boolean) =>
  run(db().rpc('respond_substitution', { p_substitution_id: id, p_accept: accept }));

export const decideSubstitution = (id: string, approve: boolean) =>
  run(db().rpc('decide_substitution', { p_substitution_id: id, p_approve: approve }));

export const cancelSubstitution = (id: string) =>
  run(db().rpc('cancel_substitution', { p_substitution_id: id }));

export const updateTimeZone = (orgId: string, timeZone: string) =>
  mustAffect(db().from('organizations').update({ time_zone: timeZone }).eq('id', orgId).select('id'));

// ---------------------------------------------------------------- igreja (migração 002200)

export type ChurchRole = 'ADMIN' | 'MEMBER' | 'VIEWER';

export interface Church {
  /** O papel desta conta na igreja. */
  role: ChurchRole;
  id: string;
  name: string;
  /** null para o visualizador. */
  code: string | null;
  total_people: number;
  /** "seats": número fixo de vagas, ou null para dividir as livres. "used": vagas que o ministério ocupa. */
  organizations: { id: string; name: string; people: number; seats?: number | null; used?: number }[];
  // Os campos abaixo só existem com a migração 002300.
  plan?: 'free' | 'up_to_25' | 'up_to_40' | 'up_to_50' | 'up_to_60' | 'unlimited';
  exempt?: boolean;
  /** null = sem limite. */
  capacity?: number | null;
  used?: number;
  reserved?: number;
  available?: number | null;
  enforced?: boolean;
}

/** Igrejas pelas quais a conta responde. null: o banco ainda não recebeu a migração. */
export async function myChurches(): Promise<Church[] | null> {
  const { data, error } = await db().rpc('my_churches');
  // PGRST202: a API não conhece a função.
  if (error?.code === 'PGRST202') return null;
  if (error) throw error;
  return (data ?? []) as Church[];
}

export const organizationChurch = (orgId: string) =>
  run<{ id: string; name: string; is_church_admin: boolean } | null>(
    db().rpc('organization_church', { p_organization_id: orgId }),
  );

export const createChurch = (name: string, orgId: string | null) =>
  run<string>(db().rpc('create_church', { p_name: name, p_organization_id: orgId }));

/** Nome da igreja do código, ou null se o código não vale. */
export const previewChurch = (code: string) => run<string | null>(db().rpc('preview_church', { p_code: code }));

export const joinChurch = (orgId: string, code: string) =>
  run<string | null>(db().rpc('join_church', { p_organization_id: orgId, p_code: code }));

export const leaveChurch = (orgId: string) => run(db().rpc('leave_church', { p_organization_id: orgId }));

/** Os ministérios continuam, independentes. */
export const deleteChurch = (churchId: string) => run(db().rpc('delete_church', { p_church_id: churchId }));

export const resetChurchCode = (churchId: string) =>
  run<string>(db().rpc('reset_church_code', { p_church_id: churchId }));

export interface ChurchAdmin {
  user_id: string;
  name: string;
  is_me: boolean;
  role: ChurchRole;
}

export const churchAdminList = (churchId: string) =>
  run<{ admins: ChurchAdmin[] }>(db().rpc('church_admin_list', { p_church_id: churchId }));

export const removeChurchAdmin = (churchId: string, userId: string) =>
  run(db().rpc('remove_church_admin', { p_church_id: churchId, p_user_id: userId }));

/** Código de uso único, válido por 7 dias. */
export const createChurchAdminInvite = (churchId: string, role: ChurchRole) =>
  run<string>(db().rpc('create_church_admin_invite', { p_church_id: churchId, p_role: role }));

export const revokeChurchAdminInvites = (churchId: string) =>
  run(db().rpc('revoke_church_admin_invites', { p_church_id: churchId }));

export const setChurchAdminRole = (churchId: string, userId: string, role: ChurchRole) =>
  run(db().rpc('set_church_admin_role', { p_church_id: churchId, p_user_id: userId, p_role: role }));

/** Igreja e papel do convite, ou null se o código não vale. */
export const previewChurchAdminInvite = (code: string) =>
  run<{ name: string; role: ChurchRole } | null>(db().rpc('preview_church_admin_invite', { p_code: code }));

export const acceptChurchAdminInvite = (code: string) =>
  run<string | null>(db().rpc('accept_church_admin_invite', { p_code: code }));

// ---------------------------------------------------------------- vagas e pedidos (migração 002300)

export interface ChurchRequest {
  organization_id: string;
  name: string;
  people: number;
  /** Vagas que a entrada passa a usar (quem já está na igreja não conta de novo). */
  new_seats?: number;
  requested_by: string;
  created_at: string;
}

/** Sem a migração as funções não existem (PGRST202): devolve undefined. */
async function optional<T>(query: PromiseLike<{ data: unknown; error: { code?: string } | null }>): Promise<T | undefined> {
  const { data, error } = await query;
  if (error?.code === 'PGRST202') return undefined;
  if (error) throw error;
  return data as T;
}

/** Pedido de entrada pendente do ministério (só o administrador dele recebe). */
export const organizationChurchRequest = (orgId: string) =>
  optional<{ church_id: string; name: string; created_at: string } | null>(
    db().rpc('organization_church_request', { p_organization_id: orgId }),
  );

export const cancelChurchRequest = (orgId: string) =>
  run(db().rpc('cancel_church_request', { p_organization_id: orgId }));

export const churchRequests = (churchId: string) =>
  optional<ChurchRequest[]>(db().rpc('church_requests', { p_church_id: churchId }));

export const answerChurchRequest = (churchId: string, orgId: string, approve: boolean) =>
  run(
    db().rpc(approve ? 'approve_church_request' : 'reject_church_request', {
      p_church_id: churchId,
      p_organization_id: orgId,
    }),
  );

// ---------------------------------------------------------------- pedido de mais vagas (migração 002700)

export interface SeatRequestStatus {
  amount: number;
  note: string | null;
  status: 'PENDING' | 'APPROVED' | 'DECLINED';
  granted: number | null;
  created_at: string;
}

/** Pedido pendente, visto pela igreja. */
export interface SeatRequest {
  organization_id: string;
  name: string;
  amount: number;
  note: string | null;
  requested_by: string | null;
  seats: number | null;
  used: number;
  created_at: string;
}

/** undefined: banco sem a migração. null: não há pedido. */
export const organizationSeatRequest = (orgId: string) =>
  optional<SeatRequestStatus | null>(db().rpc('organization_seat_request', { p_organization_id: orgId }));

export const requestMoreSeats = (orgId: string, amount: number, note: string | null) =>
  run(db().rpc('request_more_seats', { p_organization_id: orgId, p_amount: amount, p_note: note }));

/** Cancela o pendente; depois da resposta, dispensa o aviso. */
export const cancelSeatRequest = (orgId: string) => run(db().rpc('cancel_seat_request', { p_organization_id: orgId }));

export const seatRequests = (churchId: string) =>
  optional<SeatRequest[] | null>(db().rpc('seat_requests', { p_church_id: churchId }));

export const approveSeatRequest = (orgId: string, seats: number) =>
  run(db().rpc('approve_seat_request', { p_organization_id: orgId, p_seats: seats }));

export const declineSeatRequest = (orgId: string) => run(db().rpc('decline_seat_request', { p_organization_id: orgId }));

export const setMinistrySeats = (orgId: string, seats: number | null) =>
  run(db().rpc('set_ministry_seats', { p_organization_id: orgId, p_seats: seats }));

// ---------------------------------------------------------------- avisos, aniversários e fotos

/** O que administradores e membros da igreja veem de um ministério dela: só leitura (migração 002600). */
export interface ViewMember {
  member_id: string;
  name: string;
  instrument: string;
  status: AttendanceStatus;
  no_show?: boolean;
  no_show_at?: string | null;
}
export interface ViewSong {
  title: string;
  artist: string;
  key?: string;
  default_key?: string;
  lead_singer_name?: string | null;
  notes?: string | null;
  technical_notes?: string | null;
  tags?: string[] | null;
  bpm?: number | null;
  time_signature?: string | null;
  cifra_club_url?: string | null;
  youtube_url?: string | null;
  spotify_url?: string | null;
  cover_url?: string | null;
}
export interface ViewEvent {
  id: string;
  title: string;
  description?: string | null;
  date: string;
  time: string;
  end_time?: string | null;
  location?: string | null;
  leader_name?: string | null;
  general_notes?: string | null;
  rehearsal_date?: string | null;
  rehearsal_time?: string | null;
  rehearsal_location?: string | null;
  team: ViewMember[];
  songs: (ViewSong & { song_id: string; position: number })[];
}
export interface ViewPerson {
  id: string;
  name: string;
  instruments: string[];
  role: UserRole;
  photoUrl?: string;
  /** Datas em que a pessoa não pode, sem os motivos. */
  blocked_dates?: string[];
}
export interface MinistryViewData {
  events: ViewEvent[];
  songs: (ViewSong & { id: string })[];
  team: ViewPerson[];
}

/** Falso só quando o banco ainda não tem a migração 002600. */
export async function hasMinistryView(orgId: string): Promise<boolean> {
  const { error } = await db().rpc('church_view_team', { p_organization_id: orgId });
  return error?.code !== 'PGRST202';
}

export async function ministryView(orgId: string): Promise<MinistryViewData> {
  const read = <T>(name: string) => run<T[] | null>(db().rpc(name, { p_organization_id: orgId })).then((list) => list ?? []);
  const [events, songs, team] = await Promise.all([
    read<ViewEvent>('church_view_events'),
    read<ViewSong & { id: string }>('church_view_songs'),
    read<ViewPerson & { avatar_url?: string | null; photo_path?: string | null }>('church_view_team'),
  ]);
  const urls = await photoLinks(team.flatMap((p) => p.photo_path ?? []));
  return {
    events,
    songs,
    team: team.map((p) => ({ ...p, photoUrl: (p.photo_path && urls.get(p.photo_path)) || p.avatar_url || undefined })),
  };
}

export const insertNotice = (id: string, orgId: string, body: string) =>
  mustAffect(db().from('notices').insert({ id, organization_id: orgId, body }).select('id'));

export const deleteNotice = (id: string) => mustAffect(db().from('notices').delete().eq('id', id).select('id'));

export async function saveBirthday(orgId: string, memberId: string, value: { day: number; month: number } | null) {
  const table = () => db().from('member_birthdays');
  if (!value) return mustAffect(table().delete().eq('member_id', memberId).select('member_id'));
  // Sem upsert: a permissão de alterar não inclui as colunas-chave.
  const updated = await run(table().update(value).eq('member_id', memberId).select('member_id'));
  if (!updated.length) {
    await mustAffect(table().insert({ organization_id: orgId, member_id: memberId, ...value }).select('member_id'));
  }
}

/** Arquivos guardados de um cadastro (a foto atual e alguma sobra). Falha vira lista vazia. */
export async function photoFiles(orgId: string, memberId: string): Promise<string[]> {
  const { data } = await db().storage.from(PHOTOS).list(`${orgId}/${memberId}`);
  return (data ?? []).map((file) => `${orgId}/${memberId}/${file.name}`);
}

/** Todos os nomes de uma pasta, de 100 em 100. Falha devolve o que já veio. */
async function listAll(folder: string): Promise<string[]> {
  const names: string[] = [];
  for (let offset = 0; ; offset += 100) {
    const { data } = await db().storage.from(PHOTOS).list(folder, { limit: 100, offset });
    names.push(...(data ?? []).map((item) => item.name));
    if ((data?.length ?? 0) < 100) return names;
  }
}

/** Arquivos da igreja inteira, inclusive de quem já saiu. */
export async function churchPhotoFiles(orgId: string): Promise<string[]> {
  const folders = await listAll(orgId);
  const files = await Promise.all(folders.map((folder) => photoFiles(orgId, folder)));
  return files.flat();
}

/** Apaga arquivos de foto. O que não sair agora fica para a limpeza, sem interromper a ação. */
export async function removePhotoFiles(paths: string[]) {
  paths.forEach((path) => links.delete(path));
  for (let from = 0; from < paths.length; from += 100) {
    await db().storage.from(PHOTOS).remove(paths.slice(from, from + 100)).catch(() => undefined);
  }
}

/** Apaga sobras (envio pela metade, saída sem internet) que esta conta pode apagar. */
export async function cleanPhotoLeftovers() {
  const { data } = await db().rpc('photo_leftovers');
  await removePhotoFiles((data ?? []) as string[]);
}

export async function savePhoto(orgId: string, memberId: string, photo: Blob) {
  const path = `${orgId}/${memberId}/${uuid()}.jpg`;
  const old = await photoFiles(orgId, memberId);
  const { error } = await db().storage.from(PHOTOS).upload(path, photo, { contentType: 'image/jpeg' });
  if (error) throw error;
  try {
    const table = () => db().from('member_photos');
    const updated = await run(table().update({ path }).eq('member_id', memberId).select('member_id'));
    if (!updated.length) {
      await mustAffect(table().insert({ organization_id: orgId, member_id: memberId, path }).select('member_id'));
    }
  } catch (failure) {
    // Só apaga quando o banco recusou. Sem resposta (rede), ele pode ter gravado: a limpeza resolve depois.
    if ((failure as { code?: string }).code) await removePhotoFiles([path]);
    throw failure;
  }
  await removePhotoFiles(old);
}

export async function deletePhoto(orgId: string, memberId: string) {
  await mustAffect(db().from('member_photos').delete().eq('member_id', memberId).select('member_id'));
  await removePhotoFiles(await photoFiles(orgId, memberId));
}

// ---------------------------------------------------------------- foto e aniversário em todos os grupos
// Cada grupo tem a própria cópia, gravada pelo aparelho da pessoa nos cadastros dela.

type Mine = { id: string; organization_id: string };

const ownMembers = (userId: string) =>
  run<Mine[]>(db().from('members').select('id, organization_id').eq('user_id', userId).order('created_at'));

/** Uma gravação por vez: a cópia automática não repõe o que acabou de ser removido. */
let profileQueue: Promise<unknown> = Promise.resolve();
function inTurn<T>(task: () => Promise<T>): Promise<T> {
  const result = profileQueue.then(task);
  profileQueue = result.catch(() => undefined);
  return result;
}

/** A pessoa enviou de novo: vale também onde o administrador tinha removido. Sem a 001500, não há o que apagar. */
const forgetRemoval = (memberId: string, kind: 'photo' | 'birthday') =>
  db().from('member_extra_removals').delete().eq('member_id', memberId).eq('kind', kind);

/** Grava em todos os cadastros; uma recusa não impede os outros e é devolvida no fim. */
async function inEveryGroup(userId: string, kind: 'photo' | 'birthday', save: (member: Mine) => Promise<void>) {
  const failures: unknown[] = [];
  for (const member of await ownMembers(userId)) {
    try {
      await save(member);
      await forgetRemoval(member.id, kind);
    } catch (failure) {
      failures.push(failure);
    }
  }
  if (failures.length) throw failures[0];
}

export const saveOwnPhoto = (userId: string, photo: Blob) =>
  inTurn(() => inEveryGroup(userId, 'photo', (m) => savePhoto(m.organization_id, m.id, photo)));

export const saveOwnBirthday = (userId: string, value: { day: number; month: number } | null) =>
  inTurn(async () => {
    if (value) return inEveryGroup(userId, 'birthday', (m) => saveBirthday(m.organization_id, m.id, value));
    const ids = (await ownMembers(userId)).map((m) => m.id);
    // Um comando só: sai de todos ou de nenhum.
    await mustAffect(db().from('member_birthdays').delete().in('member_id', ids).select('member_id'));
  });

export const deleteOwnPhoto = (userId: string) =>
  inTurn(async () => {
    const mine = await ownMembers(userId);
    await mustAffect(db().from('member_photos').delete().in('member_id', mine.map((m) => m.id)).select('member_id'));
    for (const m of mine) await removePhotoFiles(await photoFiles(m.organization_id, m.id));
  });

/** Entre fotos de grupos diferentes (de antes desta versão), a enviada por último. */
async function newestPhoto(rows: Row[]): Promise<string> {
  if (rows.length === 1) return rows[0].path;
  const dated = await Promise.all(
    rows.map(async ({ path }) => {
      const cut = path.lastIndexOf('/');
      const { data } = await db().storage.from(PHOTOS).list(path.slice(0, cut));
      return { path, at: data?.find((file) => file.name === path.slice(cut + 1))?.created_at ?? '' };
    }),
  );
  return dated.sort((a, b) => b.at.localeCompare(a.at))[0].path;
}

/**
 * Completa os grupos que ainda não têm a foto ou o aniversário (grupo novo, ou enviados antes).
 * Só com a migração 001500, que diz onde o administrador removeu. Devolve true se gravou algo.
 */
export const syncProfile = (userId: string) =>
  inTurn(async () => {
    const mine = await ownMembers(userId);
    if (mine.length < 2) return false;
    const ids = mine.map((m) => m.id);
    const removals = await run(db().from('member_extra_removals').select('member_id, kind').in('member_id', ids));
    const [photos, birthdays] = await Promise.all([
      run(db().from('member_photos').select('member_id, path').in('member_id', ids)),
      run(db().from('member_birthdays').select('member_id, day, month').in('member_id', ids)),
    ]);
    const missing = (rows: Row[], kind: string) => {
      const skip = removals.filter((r) => r.kind === kind).map((r) => r.member_id);
      const targets = groupsMissing(ids, rows.map((r) => r.member_id), skip);
      return mine.filter((m) => targets.includes(m.id));
    };
    let changed = false;
    const copy = async (task: () => Promise<void>) => {
      try {
        await task();
        changed = true;
      } catch {
        // Fica para a próxima vez.
      }
    };
    const withoutPhoto = missing(photos, 'photo');
    if (withoutPhoto.length) {
      await copy(async () => {
        const { data: file, error } = await db().storage.from(PHOTOS).download(await newestPhoto(photos));
        if (error) throw error;
        for (const m of withoutPhoto) await copy(() => savePhoto(m.organization_id, m.id, file));
      });
    }
    for (const m of missing(birthdays, 'birthday')) {
      const { day, month } = birthdays[0];
      await copy(() => saveBirthday(m.organization_id, m.id, { day, month }));
    }
    return changed;
  }).catch(() => false);
