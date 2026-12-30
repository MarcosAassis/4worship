// A igreja vê os ministérios, só leitura (migração 002600). Só o Supabase local.
// Uso: node --test supabase/tests/igreja_ve.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { buildChurch, client, day, denied, fails, key, nothing, ok, run, signUp, sql, url } from './apoio.mjs';

const psql = (input) => execFileSync('docker', ['exec', '-i', 'supabase_db_4worship', 'psql', '-U', 'postgres', '-d', 'postgres', '-tAq', '-v', 'ON_ERROR_STOP=1'],
  { input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
const migrate = () => psql(readFileSync(new URL('../migrations/20261228002600_igreja_ve_ministerios.sql', import.meta.url), 'utf8'));
migrate();

const m = await buildChurch(`ver-${run}`);
const { admin, lider, musico, musico2 } = m.who;
const [boss, helper, viewer, outsider, otherBoss] = await Promise.all(
  ['chefe-ver', 'membro-ver', 'olha-ver', 'fora-ver', 'outra-ver'].map(signUp));
const church = ok(await boss.rpc('create_church', { p_name: `Igreja Ver ${run}`, p_organization_id: null }));
ok(await otherBoss.rpc('create_church', { p_name: `Outra Ver ${run}`, p_organization_id: null }));
for (const [person, p_role] of [[helper, 'MEMBER'], [viewer, 'VIEWER']]) {
  const p_code = ok(await boss.rpc('create_church_admin_invite', { p_church_id: church, p_role }));
  ok(await person.rpc('accept_church_admin_invite', { p_code }));
}
const churchCode = ok(await boss.rpc('my_churches'))[0].code;
const link = async () => {
  ok(await admin.rpc('join_church', { p_organization_id: m.id, p_code: churchCode }));
  ok(await boss.rpc('approve_church_request', { p_church_id: church, p_organization_id: m.id }));
};
await link();

// Cenário: contatos, motivos, falta, rascunho, ensaio e repertório.
ok(await musico.update('members', `id=eq.${musico.memberId}`, { phone: '11 90000-1234', instruments: ['Baixo'] }));
const past = await m.event({ date: day(-3), status: 'PUBLISHED', title: 'Culto passado' },
  [[musico, 'Baixo'], [musico2, 'Bateria']]);
const next = await m.event({ date: day(8), status: 'PUBLISHED', title: 'Culto futuro', rehearsal_date: day(7),
  rehearsal_time: '20:00', rehearsal_location: 'Sala de ensaio' });
const draft = await m.event({ date: day(9), status: 'DRAFT', title: 'RASCUNHO-SECRETO' });
ok(await admin.rpc('set_no_show', { p_event_member_id: past.lines[0], p_no_show: true }));
ok(await musico.rpc('respond_to_event', { p_event_member_id: next.lines[0], p_status: 'DECLINED', p_reason: 'MOTIVO-RECUSA' }));
ok(await musico.insert('unavailability', { ...m.org, member_id: musico.memberId, date: day(20), reason: 'MOTIVO-SAUDE' }));

const NAMES = ['church_view_events', 'church_view_songs', 'church_view_team'];
const view = async (person) => Object.fromEntries(await Promise.all(NAMES.map(async (name) =>
  [name.slice('church_view_'.length), ok(await person.rpc(name, { p_organization_id: m.id }))])));
const blocked = async (person, id = m.id) => {
  for (const name of NAMES) {
    const res = await person.rpc(name, { p_organization_id: id });
    if (person.token) fails(res, /not_allowed/);
    else denied(res);
  }
};

test('ADMIN e MEMBER da igreja veem escalas, repertório, equipe, datas e faltas', async () => {
  for (const person of [boss, helper]) {
    const { events, songs, team } = await view(person);
    assert.deepEqual(events.map((e) => e.title), ['Culto passado', 'Culto futuro']);
    const [first, second] = events;
    assert.deepEqual(first.team.map((l) => [l.member_id, l.instrument, l.no_show, l.status]),
      [[musico.memberId, 'Baixo', true, 'PENDING'], [musico2.memberId, 'Bateria', false, 'PENDING']]);
    assert.ok(first.team[0].no_show_at);
    assert.equal(second.team[0].status, 'DECLINED');
    assert.deepEqual([second.rehearsal_date, second.rehearsal_time, second.rehearsal_location], [day(7), '20:00:00', 'Sala de ensaio']);
    assert.deepEqual(second.songs.map((s) => [s.title, s.key]), [['Exemplo', 'Em']]);
    assert.deepEqual(songs.map((s) => [s.title, s.default_key]), [['Exemplo', 'G']]);
    assert.equal(team.length, 5);
    const bass = team.find((p) => p.id === musico.memberId);
    assert.deepEqual([bass.instruments, bass.role, bass.blocked_dates], [['Baixo'], 'MUSICIAN', [day(20)]]);
    assert.deepEqual(Object.keys(bass).sort(), ['avatar_url', 'blocked_dates', 'id', 'instruments', 'name', 'photo_path', 'role']);
  }
});

test('sem contatos, motivos, rascunhos nem códigos', async () => {
  const text = JSON.stringify(await view(boss));
  for (const secret of ['90000-1234', '@example.com', 'MOTIVO-', 'RASCUNHO', draft.id, m.code, churchCode]) {
    assert.ok(!text.includes(secret), secret);
  }
  assert.doesNotMatch(text, /"(phone|email|reason|decline_reason|user_id|code)"/);
});

test('VIEWER, quem é só do ministério, outra igreja e visitante não veem', async () => {
  for (const person of [viewer, admin, lider, musico, outsider, otherBoss, client(null)]) await blocked(person);
  await blocked(boss, randomUUID());
  await blocked(boss, null);
});

test('nada é liberado nas tabelas nem para alterar', async () => {
  for (const person of [boss, helper]) {
    for (const table of ['organizations', 'members', 'events', 'event_members', 'songs', 'setlist_songs',
      'unavailability', 'unavailability_reasons', 'roster_private', 'organization_invites']) nothing(await person.select(table));
    nothing(await person.update('events', `id=eq.${next.id}`, { title: 'x' }));
    nothing(await person.remove('songs', `organization_id=eq.${m.id}`));
    denied(await person.insert('songs', { ...m.org, title: 'x', artist: 'x', default_key: 'C' }));
    fails(await person.rpc('set_no_show', { p_event_member_id: past.lines[1], p_no_show: true }), /not_allowed/);
  }
});

test('fotos: a igreja lê as em uso, e só enquanto o ministério está ligado; não envia nem apaga', async () => {
  const path = `${m.id}/${musico.memberId}/${randomUUID()}.jpg`;
  const storage = async (person, method, route, body, type = 'application/json') => {
    const res = await fetch(`${url}/storage/v1${route}`,
      { method, headers: { apikey: key, Authorization: `Bearer ${person.token}`, 'Content-Type': type }, body });
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  const sign = (person) => storage(person, 'POST', `/object/sign/member-photos/${path}`, '{"expiresIn":60}');
  const send = (person, name) => storage(person, 'POST', `/object/member-photos/${name}`, Buffer.from([0xff, 0xd8, 0xff, 0xd9]), 'image/jpeg');
  ok(await send(musico, path));
  // Antes de a foto estar em uso, a igreja não a lê.
  assert.ok((await sign(boss)).status >= 400);
  ok(await musico.insert('member_photos', { ...m.org, member_id: musico.memberId, path }));
  ok(await sign(boss));
  ok(await sign(helper));
  assert.equal((await view(boss)).team.find((p) => p.id === musico.memberId).photo_path, path);
  for (const person of [viewer, outsider, otherBoss]) assert.ok((await sign(person)).status >= 400);
  assert.ok((await send(boss, `${m.id}/${musico.memberId}/${randomUUID()}.jpg`)).status >= 400);
  await storage(boss, 'DELETE', `/object/member-photos/${path}`);
  assert.equal(sql(`select count(*) from storage.objects where name = '${path}'`), '1');

  ok(await boss.rpc('set_church_admin_role', { p_church_id: church, p_user_id: helper.userId, p_role: 'VIEWER' }));
  await blocked(helper);
  assert.ok((await sign(helper)).status >= 400);
  ok(await admin.rpc('leave_church', { p_organization_id: m.id }));
  await blocked(boss);
  assert.ok((await sign(boss)).status >= 400);
});

test('rodar o arquivo de novo não dá erro', () => migrate());
