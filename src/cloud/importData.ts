import type { Song, User, WorshipEvent, ScheduleMember, SetlistSong } from '../types';
import { safeCifraClubUrl, safeHttpUrl } from '../services/cifraClub';
import { isDuration, safeCoverUrl } from '../services/songMedia';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Raw = any;

export interface ImportPlan {
  songs: Song[];
  events: WorshipEvent[];
  /** O que ficou de fora, em frases para a pessoa ler. */
  skipped: string[];
}

const norm = (value: unknown) =>
  String(value ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();

const text = (value: unknown, max: number): string | undefined =>
  typeof value === 'string' && value.trim() && value.length <= max ? value.trim() : undefined;

const KEY = /^[A-G](#|b)?m?$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** Recusa datas que não existem, como 31 de fevereiro. */
function isRealDate(value: unknown): value is string {
  if (typeof value !== 'string' || !DATE.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(value) && !value.startsWith('0000');
}
const STAMP = (value: unknown) =>
  typeof value === 'string' && isRealDate(value.slice(0, 10)) && !Number.isNaN(Date.parse(value))
    ? value
    : undefined;

/**
 * Decide o que gravar a partir de um dados.json. Só leva campos conhecidos
 * (nada de cifra ou letra), não inventa dados e não repete o que já existe.
 */
export function planImport(
  file: unknown,
  existing: { organizationId: string; songs: Song[]; events: WorshipEvent[]; users: User[] },
  id: () => string,
): ImportPlan {
  const data = file as { songs?: Raw[]; events?: Raw[] };
  if (!Array.isArray(data?.songs) || !Array.isArray(data?.events)) {
    throw new Error('O arquivo não parece um dados.json do 4worship.');
  }
  const skipped: string[] = [];
  const songs: Song[] = [];
  const songKey = (title: unknown, artist: unknown) => `${norm(title)}::${norm(artist)}`;
  const known = new Map(existing.songs.map((s) => [songKey(s.title, s.artist), s]));
  const fromFileId = new Map<string, Song>();

  for (const raw of data.songs) {
    const title = text(raw?.title, 200);
    const artist = text(raw?.artist, 200);
    const label = `Música "${raw?.title ?? 'sem título'}"`;
    if (!title || !artist) {
      skipped.push(`${label}: sem título ou artista válido.`);
      continue;
    }
    const found = known.get(songKey(title, artist));
    if (found) {
      fromFileId.set(raw.id, found);
      skipped.push(`${label}: já está no repertório (ou foi excluída dele).`);
      continue;
    }
    if (!KEY.test(raw.defaultKey ?? '')) {
      skipped.push(`${label}: tom inválido.`);
      continue;
    }
    const drop = (field: string) => skipped.push(`${label}: ${field} não foi importado.`);
    const bpm = Number.isInteger(raw.bpm) && raw.bpm >= 20 && raw.bpm <= 400 ? raw.bpm : undefined;
    if (raw.bpm && !bpm) drop('o BPM');
    const link = (value: unknown, check: (v: string) => string | undefined, field: string) => {
      const ok = typeof value === 'string' && value.length <= 2000 ? check(value) : undefined;
      if (value && !ok) drop(field);
      return ok;
    };
    const notes = text(raw.technicalNotes, 1000);
    if (raw.technicalNotes && !notes) drop('a observação de arranjo');
    const song: Song = {
      id: id(),
      organizationId: existing.organizationId,
      title,
      artist,
      defaultKey: raw.defaultKey,
      bpm,
      timeSignature: text(raw.timeSignature, 10),
      cifraClubUrl: link(raw.cifraClubUrl, safeCifraClubUrl, 'o link do Cifra Club'),
      youtubeUrl: link(raw.youtubeUrl, safeHttpUrl, 'o link do YouTube'),
      spotifyUrl: link(raw.spotifyUrl, safeHttpUrl, 'o link do Spotify'),
      tags: Array.isArray(raw.tags) ? raw.tags.filter((t: unknown) => typeof t === 'string') : [],
      technicalNotes: notes,
      coverUrl: safeCoverUrl(raw.coverUrl),
      durationSeconds: isDuration(raw.durationSeconds) ? raw.durationSeconds : undefined,
      updatedAt: new Date().toISOString(),
    };
    songs.push(song);
    known.set(songKey(title, artist), song);
    fromFileId.set(raw.id, song);
  }

  const byEmail = new Map(existing.users.filter((u) => u.email).map((u) => [norm(u.email), u]));
  const byName = new Map<string, User | null>();
  for (const user of existing.users) byName.set(norm(user.name), byName.has(norm(user.name)) ? null : user);
  const matchUser = (raw: Raw): User | undefined =>
    (raw?.email ? byEmail.get(norm(raw.email)) : undefined) ?? byName.get(norm(raw?.name)) ?? undefined;

  const eventKey = (title: unknown, date: unknown, time: unknown) =>
    `${norm(title)}::${date}::${String(time).slice(0, 5)}`;
  const knownEvents = new Set(existing.events.map((e) => eventKey(e.title, e.date, e.time)));
  const events: WorshipEvent[] = [];
  const missing = new Set<string>();

  for (const raw of data.events) {
    const title = text(raw?.title, 200);
    const label = `Escala "${raw?.title ?? 'sem título'}" (${raw?.date ?? 'sem data'})`;
    if (title && !isRealDate(raw.date)) {
      skipped.push(`${label}: a data não existe.`);
      continue;
    }
    if (!title || !TIME.test(raw.time ?? '')) {
      skipped.push(`${label}: título ou horário inválido.`);
      continue;
    }
    if (knownEvents.has(eventKey(title, raw.date, raw.time))) {
      skipped.push(`${label}: já existe.`);
      continue;
    }
    knownEvents.add(eventKey(title, raw.date, raw.time));

    const userByFileId = new Map<string, User>();
    const members: ScheduleMember[] = [];
    const taken = new Set<string>();
    for (const m of Array.isArray(raw.members) ? raw.members : []) {
      const user = matchUser(m?.user);
      if (!user) {
        missing.add(m?.user?.name ?? 'sem nome');
        continue;
      }
      userByFileId.set(m.userId, user);
      const instrument = text(m.instrument, 40);
      if (!instrument || taken.has(`${user.id}::${instrument}`)) continue;
      taken.add(`${user.id}::${instrument}`);
      members.push({
        id: id(),
        userId: user.id,
        user,
        instrument: instrument as ScheduleMember['instrument'],
        status: ['CONFIRMED', 'DECLINED'].includes(m.status) ? m.status : 'PENDING',
        declineReason: text(m.declineReason, 500),
        token: '',
        notifiedAt: STAMP(m.notifiedAt),
        respondedAt: STAMP(m.respondedAt),
      });
    }

    const setlist: SetlistSong[] = [];
    for (const item of Array.isArray(raw.setlist) ? raw.setlist : []) {
      const song = fromFileId.get(item?.songId) ?? known.get(songKey(item?.song?.title, item?.song?.artist));
      if (!song || !KEY.test(item?.assignedKey ?? '')) {
        skipped.push(`${label}: a música "${item?.song?.title ?? item?.songId}" ficou fora da ordem do culto.`);
        continue;
      }
      setlist.push({
        id: id(),
        songId: song.id,
        song,
        assignedKey: item.assignedKey,
        leadSingerId: userByFileId.get(item.leadSingerId)?.id,
        order: setlist.length + 1,
        customNotes: text(item.customNotes, 500),
      });
    }

    const rehearsalDate = isRealDate(raw.rehearsalDate) ? raw.rehearsalDate : undefined;
    if (!rehearsalDate && (raw.rehearsalDate || raw.rehearsalTime || raw.rehearsalLocation)) {
      skipped.push(`${label}: o ensaio não foi importado (dia inválido ou ausente).`);
    }

    const leader = userByFileId.get(raw.leaderId) ?? matchUser({ name: raw.leaderName });
    events.push({
      id: id(),
      organizationId: existing.organizationId,
      title,
      description: text(raw.description, 2000),
      date: raw.date,
      time: raw.time.slice(0, 5),
      endTime: TIME.test(raw.endTime ?? '') ? raw.endTime.slice(0, 5) : undefined,
      location: text(raw.location, 200) ?? '',
      leaderId: leader?.id ?? '',
      leaderName: text(raw.leaderName, 120) ?? '',
      status: ['PUBLISHED', 'COMPLETED'].includes(raw.status) ? raw.status : 'DRAFT',
      generalNotes: text(raw.generalNotes, 2000),
      // Só o arquivo de um ministério de dança traz isto.
      ...(raw.purpose === 'presentation' && { purpose: 'presentation' as const }),
      ...(rehearsalDate && {
        rehearsalDate,
        rehearsalTime: TIME.test(raw.rehearsalTime ?? '') ? raw.rehearsalTime.slice(0, 5) : undefined,
        rehearsalLocation: text(raw.rehearsalLocation, 120),
      }),
      createdAt: new Date().toISOString(),
      members,
      setlist,
    });
  }

  if (missing.size) {
    skipped.push(`Fora das escalas por não estarem na equipe: ${[...missing].join(', ')}.`);
  }
  return { songs, events, skipped };
}
