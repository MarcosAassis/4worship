// Testes de isolamento contra o Supabase LOCAL (Auth + API + banco de verdade).
// Uso: npx supabase start && node --test supabase/tests/isolamento.test.mjs
// As chaves são lidas de `supabase status` na hora; nada fica gravado no repositório.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

function localConfig() {
  if (process.env.SUPABASE_TEST_URL) {
    return { url: process.env.SUPABASE_TEST_URL, key: process.env.SUPABASE_TEST_ANON_KEY };
  }
  const cli = process.env.SUPABASE_BIN || 'npx supabase';
  const out = execSync(`${cli} status -o json`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const status = JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1));
  return { url: status.API_URL, key: status.PUBLISHABLE_KEY || status.ANON_KEY };
}

const { url, key } = localConfig();
// Nunca rodar contra a nuvem: os testes criam e apagam dados.
assert.match(url, /^http:\/\/(127\.0\.0\.1|localhost)[:/]/, 'os testes só rodam no Supabase local');

const run = randomUUID().slice(0, 8);

async function call(token, method, path, body, prefer) {
  const headers = { apikey: key, 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (prefer) headers.Prefer = prefer;
  const res = await fetch(url + path, { method, headers, body: body && JSON.stringify(body) });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

const rows = 'return=representation';

function client(token) {
  return {
    select: (table, query = '') => call(token, 'GET', `/rest/v1/${table}?select=*${query}`),
    insert: (table, data) => call(token, 'POST', `/rest/v1/${table}`, data, rows),
    update: (table, query, data) => call(token, 'PATCH', `/rest/v1/${table}?${query}`, data, rows),
    remove: (table, query) => call(token, 'DELETE', `/rest/v1/${table}?${query}`, undefined, rows),
    rpc: (name, args) => call(token, 'POST', `/rest/v1/rpc/${name}`, args),
  };
}

async function signUp(label) {
  const email = `${label}-${run}@example.com`;
  const res = await call(null, 'POST', '/auth/v1/signup', {
    email,
    password: `Teste-${randomUUID()}`,
    data: { name: `Teste ${label}` },
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return { ...client(res.body.access_token), email, userId: res.body.user.id };
}

const ok = (res) => {
  assert.ok(res.status < 300, `esperava sucesso, veio ${res.status} ${JSON.stringify(res.body)}`);
  return res.body;
};
/** Recusado com erro. */
const denied = (res) => assert.ok([401, 403].includes(res.status), `esperava recusa, veio ${res.status} ${JSON.stringify(res.body)}`);
/** O RLS esconde as linhas: a resposta é uma lista vazia. */
const nothing = (res) => assert.deepEqual(ok(res), []);
const fails = (res, pattern) => {
  assert.ok(res.status >= 400, `esperava erro, veio ${res.status}`);
  assert.match(JSON.stringify(res.body), pattern);
};

const TABLES = [
  'organizations', 'organization_invites', 'members', 'songs', 'events',
  'event_members', 'setlist_songs', 'unavailability', 'weekly_availability',
];

// Igreja A: admin, líder, músico, músico2. Igreja B: admin, músico. "fora": sem igreja.
let adminA, liderA, musicoA, musico2A, adminB, musicoB, fora, anon;
const A = {};
const B = {};

const code = async (who, org) => ok(await who.select('organization_invites', `&organization_id=eq.${org}`))[0].code;

async function buildChurch(church, admin, musician, label) {
  church.id = ok(await admin.rpc('create_organization', { p_name: `Igreja ${label} ${run}` }));
  church.code = await code(admin, church.id);
  const joined = ok(await musician.rpc('join_organization', { p_code: church.code }));
  assert.equal(joined.ok, true);
  assert.equal(joined.role, 'MUSICIAN');
  church.musicianId = joined.member_id;
  church.adminId = ok(await admin.select('members', `&user_id=eq.${admin.userId}`))[0].id;
  const org = { organization_id: church.id };
  church.songId = ok(await admin.insert('songs', { ...org, title: 'Exemplo', artist: 'Fictício', default_key: 'G' }))[0].id;
  church.eventId = ok(await admin.insert('events', { ...org, title: 'Culto', date: '2030-01-06', time: '19:00', status: 'PUBLISHED' }))[0].id;
  church.rosterId = ok(await admin.insert('event_members', { ...org, event_id: church.eventId, member_id: church.musicianId, instrument: 'Baixo' }))[0].id;
  ok(await admin.insert('setlist_songs', { ...org, event_id: church.eventId, song_id: church.songId, assigned_key: 'Em', position: 1 }));
  ok(await admin.insert('unavailability', { ...org, member_id: church.adminId, date: '2030-01-01' }));
  ok(await admin.insert('weekly_availability', { ...org, member_id: church.adminId, day: 'QUARTA', available: false }));
}

before(async () => {
  anon = client(null);
  [adminA, liderA, musicoA, musico2A, adminB, musicoB, fora] = await Promise.all(
    ['admin-a', 'lider-a', 'musico-a', 'musico2-a', 'admin-b', 'musico-b', 'fora'].map(signUp),
  );
  await buildChurch(A, adminA, musicoA, 'A');
  await buildChurch(B, adminB, musicoB, 'B');
  A.leaderId = ok(await liderA.rpc('join_organization', { p_code: A.code })).member_id;
  A.musician2Id = ok(await musico2A.rpc('join_organization', { p_code: A.code })).member_id;
  ok(await adminA.rpc('set_member_role', { p_member_id: A.leaderId, p_role: 'TEAM_LEADER' }));
});

test('visitante sem login não lê nem grava nada', async () => {
  for (const table of TABLES) {
    denied(await anon.select(table));
    denied(await anon.remove(table, `${table === 'organizations' ? 'id' : 'organization_id'}=not.is.null`));
  }
  denied(await anon.rpc('create_organization', { p_name: 'x' }));
  denied(await anon.rpc('join_organization', { p_code: A.code }));
  denied(await anon.rpc('regenerate_invite_code', { p_organization_id: A.id }));
});

test('uma igreja não vê nenhuma linha da outra, em nenhuma tabela', async () => {
  for (const [who, own, other] of [[adminA, A, B], [musicoA, A, B], [adminB, B, A], [musicoB, B, A]]) {
    for (const table of TABLES) {
      const column = table === 'organizations' ? 'id' : 'organization_id';
      nothing(await who.select(table, `&${column}=eq.${other.id}`));
      for (const row of ok(await who.select(table))) assert.equal(row[column], own.id, table);
    }
  }
  for (const table of TABLES) nothing(await fora.select(table));
});

test('uma igreja não grava, altera nem apaga na outra', async () => {
  const org = { organization_id: B.id };
  denied(await adminA.insert('songs', { ...org, title: 'x', artist: 'x', default_key: 'C' }));
  denied(await adminA.insert('events', { ...org, title: 'x', date: '2030-02-01', time: '10:00' }));
  denied(await adminA.insert('members', { ...org, name: 'Intruso' }));
  denied(await adminA.insert('event_members', { ...org, event_id: B.eventId, member_id: B.musicianId, instrument: 'Baixo' }));
  denied(await adminA.insert('setlist_songs', { ...org, event_id: B.eventId, song_id: B.songId, assigned_key: 'C' }));
  denied(await adminA.insert('unavailability', { ...org, member_id: B.musicianId, date: '2030-03-01' }));
  denied(await adminA.insert('weekly_availability', { ...org, member_id: B.musicianId, day: 'SABADO' }));

  nothing(await adminA.update('organizations', `id=eq.${B.id}`, { name: 'tomada' }));
  nothing(await adminA.update('songs', `id=eq.${B.songId}`, { title: 'tomada' }));
  nothing(await adminA.update('events', `id=eq.${B.eventId}`, { title: 'tomada' }));
  nothing(await adminA.update('members', `id=eq.${B.musicianId}`, { name: 'tomado' }));
  nothing(await adminA.update('event_members', `id=eq.${B.rosterId}`, { status: 'DECLINED' }));
  for (const table of ['members', 'songs', 'events', 'event_members', 'setlist_songs', 'unavailability', 'weekly_availability']) {
    nothing(await adminA.remove(table, `organization_id=eq.${B.id}`));
    assert.ok(ok(await adminB.select(table)).length > 0, `${table} da igreja B foi apagada`);
  }
  denied(await adminA.rpc('regenerate_invite_code', { p_organization_id: B.id }));
  denied(await adminA.rpc('set_member_role', { p_member_id: B.musicianId, p_role: 'ADMIN' }));
  denied(await adminA.rpc('delete_organization', { p_organization_id: B.id, p_confirm_name: `Igreja B ${run}` }));
  denied(await adminA.rpc('respond_to_event', { p_event_member_id: B.rosterId, p_status: 'CONFIRMED' }));
});

test('não dá para misturar registros de igrejas diferentes', async () => {
  const org = { organization_id: A.id };
  for (const res of [
    await adminA.insert('event_members', { ...org, event_id: A.eventId, member_id: B.musicianId, instrument: 'Baixo' }),
    await adminA.insert('event_members', { ...org, event_id: B.eventId, member_id: A.musicianId, instrument: 'Baixo' }),
    await adminA.insert('setlist_songs', { ...org, event_id: A.eventId, song_id: B.songId, assigned_key: 'C' }),
    await adminA.update('events', `id=eq.${A.eventId}`, { leader_member_id: B.adminId }),
  ]) fails(res, /foreign key/);
  denied(await adminA.update('songs', `id=eq.${A.songId}`, { organization_id: B.id }));
});

test('músico lê, mas não grava', async () => {
  for (const table of TABLES.filter((t) => t !== 'organization_invites')) {
    assert.ok(ok(await musicoA.select(table)).length > 0, table);
  }
  const org = { organization_id: A.id };
  denied(await musicoA.insert('songs', { ...org, title: 'x', artist: 'x', default_key: 'C' }));
  denied(await musicoA.insert('events', { ...org, title: 'x', date: '2030-02-01', time: '10:00' }));
  denied(await musicoA.insert('members', { ...org, name: 'x' }));
  denied(await musicoA.insert('event_members', { ...org, event_id: A.eventId, member_id: A.musicianId, instrument: 'Violão' }));
  denied(await musicoA.insert('setlist_songs', { ...org, event_id: A.eventId, song_id: A.songId, assigned_key: 'C' }));
  nothing(await musicoA.update('organizations', `id=eq.${A.id}`, { name: 'x' }));
  nothing(await musicoA.update('songs', `id=eq.${A.songId}`, { title: 'x' }));
  nothing(await musicoA.update('events', `id=eq.${A.eventId}`, { title: 'x' }));
  nothing(await musicoA.update('members', `id=eq.${A.musician2Id}`, { name: 'x' }));
  nothing(await musicoA.update('event_members', `id=eq.${A.rosterId}`, { status: 'CONFIRMED' }));
  nothing(await musicoA.remove('songs', `id=eq.${A.songId}`));
  nothing(await musicoA.remove('events', `id=eq.${A.eventId}`));
  nothing(await musicoA.remove('event_members', `id=eq.${A.rosterId}`));
  nothing(await musicoA.remove('members', `id=eq.${A.musician2Id}`));
});

test('o código de convite não aparece para músico nem para gente de fora', async () => {
  nothing(await musicoA.select('organization_invites'));
  nothing(await fora.select('organization_invites'));
  assert.equal(ok(await liderA.select('organization_invites')).length, 1);
  denied(await liderA.update('organization_invites', `organization_id=eq.${A.id}`, { code: 'AAAAAAAA' }));
  denied(await musicoA.rpc('regenerate_invite_code', { p_organization_id: A.id }));
});

test('ninguém se promove', async () => {
  for (const who of [musicoA, liderA]) {
    const id = who === musicoA ? A.musicianId : A.leaderId;
    denied(await who.update('members', `id=eq.${id}`, { role: 'ADMIN' }));
    denied(await who.rpc('set_member_role', { p_member_id: id, p_role: 'ADMIN' }));
  }
  denied(await liderA.insert('members', { organization_id: A.id, name: 'x', role: 'ADMIN' }));
  denied(await liderA.insert('members', { organization_id: A.id, name: 'x', user_id: fora.userId }));
  denied(await adminA.update('members', `id=eq.${A.musicianId}`, { user_id: fora.userId }));
  denied(await fora.insert('members', { organization_id: A.id, name: 'x' }));
  // Entrar de novo com o código não muda o papel.
  assert.equal(ok(await musicoA.rpc('join_organization', { p_code: A.code })).role, 'MUSICIAN');
});

test('líder grava o repertório e a escala, mas não mexe no administrador', async () => {
  const song = ok(await liderA.insert('songs', { organization_id: A.id, title: 'Outra', artist: 'Fictício', default_key: 'Am' }))[0];
  assert.equal(ok(await liderA.update('songs', `id=eq.${song.id}`, { title: 'Outra 2' })).length, 1);
  assert.equal(ok(await liderA.remove('songs', `id=eq.${song.id}`)).length, 1);
  assert.equal(ok(await liderA.update('events', `id=eq.${A.eventId}`, { status: 'PUBLISHED' })).length, 1);
  nothing(await liderA.update('members', `id=eq.${A.adminId}`, { name: 'x' }));
  nothing(await liderA.remove('members', `id=eq.${A.adminId}`));
});

test('música usada em escala é arquivada, não apagada', async () => {
  fails(await adminA.remove('songs', `id=eq.${A.songId}`), /foreign key/);
  assert.equal(ok(await adminA.update('songs', `id=eq.${A.songId}`, { archived_at: new Date().toISOString() })).length, 1);
});

test('músico cuida só da própria indisponibilidade', async () => {
  const own = { organization_id: A.id, member_id: A.musicianId };
  const other = { organization_id: A.id, member_id: A.musician2Id };
  ok(await musicoA.insert('unavailability', { ...own, date: '2030-04-01' }));
  ok(await musicoA.insert('weekly_availability', { ...own, day: 'SABADO', available: false }));
  denied(await musicoA.insert('unavailability', { ...other, date: '2030-04-01' }));
  denied(await musicoA.insert('weekly_availability', { ...other, day: 'SABADO' }));
  nothing(await musicoA.update('unavailability', `member_id=eq.${A.adminId}`, { reason: 'x' }));
  nothing(await musicoA.remove('unavailability', `member_id=eq.${A.adminId}`));
  nothing(await musicoA.remove('weekly_availability', `member_id=eq.${A.adminId}`));
  assert.equal(ok(await musicoA.remove('unavailability', `member_id=eq.${A.musicianId}`)).length, 1);
  ok(await liderA.insert('unavailability', { ...other, date: '2030-05-01' }));
});

test('confirmação de presença só na própria escala', async () => {
  denied(await musico2A.rpc('respond_to_event', { p_event_member_id: A.rosterId, p_status: 'CONFIRMED' }));
  denied(await adminA.rpc('respond_to_event', { p_event_member_id: A.rosterId, p_status: 'CONFIRMED' }));
  fails(await musicoA.rpc('respond_to_event', { p_event_member_id: A.rosterId, p_status: 'PENDING' }), /invalid_status/);
  ok(await musicoA.rpc('respond_to_event', { p_event_member_id: A.rosterId, p_status: 'DECLINED', p_reason: 'viagem' }));
  const [row] = ok(await adminA.select('event_members', `&id=eq.${A.rosterId}`));
  assert.equal(row.status, 'DECLINED');
  // Fase 2: o motivo saiu da linha da escala, que todos leem.
  assert.equal(row.decline_reason, null);
  assert.equal(ok(await adminA.select('roster_private', `&event_member_id=eq.${A.rosterId}`))[0].decline_reason, 'viagem');
  assert.ok(row.responded_at);
});

test('cadastro feito pelo líder é ligado à conta com o mesmo e-mail', async () => {
  const novo = await signUp('convidado');
  const [profile] = ok(await liderA.insert('members', { organization_id: A.id, name: 'Convidado', email: novo.email.toUpperCase(), instruments: ['Bateria'] }));
  const joined = ok(await novo.rpc('join_organization', { p_code: `${A.code.slice(0, 4).toLowerCase()}-${A.code.slice(4)}` }));
  assert.equal(joined.member_id, profile.id);
  assert.equal(joined.role, 'MUSICIAN');
});

test('o último administrador não sai nem se rebaixa', async () => {
  fails(await adminA.rpc('leave_organization', { p_organization_id: A.id }), /last_admin/);
  fails(await adminA.rpc('set_member_role', { p_member_id: A.adminId, p_role: 'MUSICIAN' }), /last_admin/);
  nothing(await adminA.remove('members', `id=eq.${A.adminId}`));
});

test('dois administradores não conseguem se apagar ao mesmo tempo', async () => {
  const um = await signUp('admin-d1');
  const dois = await signUp('admin-d2');
  const org = ok(await um.rpc('create_organization', { p_name: `Igreja D ${run}` }));
  const invite = await code(um, org);
  let [vivo, outro] = [um, dois];
  let vivoId = ok(await um.select('members', `&user_id=eq.${um.userId}`))[0].id;
  let outroId = ok(await dois.rpc('join_organization', { p_code: invite })).member_id;
  const admins = async (who) => ok(await who.select('members', `&organization_id=eq.${org}&role=eq.ADMIN`)).length;

  // Corrida: várias rodadas, sempre tem de sobrar um administrador.
  for (let i = 0; i < 10; i += 1) {
    ok(await vivo.rpc('set_member_role', { p_member_id: outroId, p_role: 'ADMIN' }));
    await Promise.all([
      vivo.remove('members', `id=eq.${outroId}`),
      outro.remove('members', `id=eq.${vivoId}`),
    ]);
    const doVivo = await admins(vivo);
    const doOutro = await admins(outro);
    assert.equal(doVivo + doOutro, 1, `rodada ${i}`);
    if (doOutro) [vivo, vivoId, outro, outroId] = [outro, outroId, vivo, vivoId];
    // Quem saiu volta pelo código, como músico.
    outroId = ok(await outro.rpc('join_organization', { p_code: invite })).member_id;
  }
});

test('quem tem conta não troca o e-mail por outro', async () => {
  for (const [who, id] of [[musicoA, A.musicianId], [liderA, A.musicianId], [adminA, A.musicianId], [adminA, A.adminId]]) {
    fails(await who.update('members', `id=eq.${id}`, { email: `outro-${run}@example.com` }), /email_locked/);
    fails(await who.update('members', `id=eq.${id}`, { email: null }), /email_locked/);
  }
  ok(await musicoA.update('members', `id=eq.${A.musicianId}`, { email: musicoA.email }));
  // Cadastro sem conta continua editável.
  const [semConta] = ok(await liderA.insert('members', { organization_id: A.id, name: 'Sem conta' }));
  assert.equal(ok(await liderA.update('members', `id=eq.${semConta.id}`, { email: `novo-${run}@example.com` })).length, 1);
});

test('o limite de ministérios conta por quem criou, mesmo depois de sair', async () => {
  const dono = await signUp('dono-e');
  const socio = await signUp('socio-e');
  for (let i = 0; i < 5; i += 1) {
    const org = ok(await dono.rpc('create_organization', { p_name: `Limite ${i} ${run}` }));
    const socioId = ok(await socio.rpc('join_organization', { p_code: await code(dono, org) })).member_id;
    ok(await dono.rpc('set_member_role', { p_member_id: socioId, p_role: 'ADMIN' }));
    ok(await dono.rpc('leave_organization', { p_organization_id: org }));
  }
  fails(await dono.rpc('create_organization', { p_name: `Limite 6 ${run}` }), /organization_limit/);
  // Ser administrador de igrejas criadas por outros não gasta o limite.
  ok(await socio.rpc('create_organization', { p_name: `Do sócio ${run}` }));
});

test('quem sai ou é removido perde o acesso', async () => {
  ok(await musico2A.rpc('leave_organization', { p_organization_id: A.id }));
  nothing(await musico2A.select('songs'));
  assert.equal(ok(await adminB.remove('members', `id=eq.${B.musicianId}`)).length, 1);
  nothing(await musicoB.select('organizations'));
  nothing(await musicoB.select('events'));
});

test('código antigo para de funcionar e chutes são limitados', async () => {
  const chutador = await signUp('chutador');
  const next = ok(await liderA.rpc('regenerate_invite_code', { p_organization_id: A.id }));
  assert.notEqual(next, A.code);
  assert.deepEqual(ok(await chutador.rpc('join_organization', { p_code: A.code })), { ok: false, error: 'invalid_code' });
  for (let i = 0; i < 9; i += 1) ok(await chutador.rpc('join_organization', { p_code: 'ZZZZ-ZZZZ' }));
  // Depois de 10 erros, nem o código certo é aceito por uma hora.
  assert.deepEqual(ok(await chutador.rpc('join_organization', { p_code: next })), { ok: false, error: 'too_many_attempts' });
  A.code = next;
});

test('apagar a igreja exige o nome exato e não afeta as outras', async () => {
  const dono = await signUp('dono-c');
  const C = {};
  await buildChurch(C, dono, await signUp('musico-c'), 'C');
  fails(await dono.rpc('delete_organization', { p_organization_id: C.id, p_confirm_name: 'errado' }), /name_mismatch/);
  ok(await dono.rpc('delete_organization', { p_organization_id: C.id, p_confirm_name: `Igreja C ${run}` }));
  nothing(await dono.select('organizations'));
  assert.equal(ok(await adminA.select('organizations')).length, 1);
});
