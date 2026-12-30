// Igreja acima dos ministérios (migração 002200). Só o Supabase local.
// Com a 002300, entrar em uma igreja passa por aprovação (veja também igreja_vagas.test.mjs).
// Uso: node --test supabase/tests/igreja.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { buildChurch, client, day, denied, fails, nothing, ok, run, signUp, sql } from './apoio.mjs';

const psql = (input) => execFileSync('docker', ['exec', '-i', 'supabase_db_4worship', 'psql', '-U', 'postgres', '-d', 'postgres', '-tAq', '-v', 'ON_ERROR_STOP=1'],
  { input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
const file = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const migrate = () => ['20261228002200_igreja', '20261228002300_igreja_vagas']
  .forEach((name) => psql(file(`../migrations/${name}.sql`)));
migrate();

// "buildChurch" é o ministério de teste (administrador, líder e três músicos).
const a = await buildChurch(`louvor-${run}`);
const b = await buildChurch(`midia-${run}`);
const outsider = await signUp('fora-igreja');
const pastor = await signUp('pastor');
const { admin, lider, musico, musico2 } = a.who;

const myChurches = async (person) => ok(await person.rpc('my_churches'));
const churchOf = async (person, id) => ok(await person.rpc('organization_church', { p_organization_id: id }));
const forget = (person) => sql(`delete from private.invite_attempts where user_id = '${person.userId}'`);
const churchId = (id) => sql(`select church_id from public.organizations where id = '${id}'`);
// Pedido do ministério e aprovação por um ADMIN da igreja.
const link = async (person, id, p_code, boss) => {
  const target = ok(await person.rpc('join_church', { p_organization_id: id, p_code }));
  ok(await boss.rpc('approve_church_request', { p_church_id: target, p_organization_id: id }));
};

let church;
let code;

test('criar: nome, quem pode e uma igreja por ministério', async () => {
  for (const p_name of ['', '   ', null, 'x'.repeat(121)]) {
    fails(await pastor.rpc('create_church', { p_name, p_organization_id: null }), /invalid_name/);
  }
  for (const person of [lider, musico, outsider, b.who.admin]) {
    fails(await person.rpc('create_church', { p_name: 'Alheia', p_organization_id: a.id }), /not_allowed/);
  }
  church = ok(await admin.rpc('create_church', { p_name: `  Igreja Exemplo ${run}  `, p_organization_id: a.id }));
  assert.equal(churchId(a.id), church);
  fails(await admin.rpc('create_church', { p_name: 'Outra', p_organization_id: a.id }), /already_in_church/);

  const [mine, ...rest] = await myChurches(admin);
  assert.equal(rest.length, 0);
  assert.equal(mine.name, `Igreja Exemplo ${run}`);
  assert.match(mine.code, /^[A-HJ-NP-Z2-9]{10}$/);
  code = mine.code;
  assert.deepEqual(mine.organizations.map((o) => [o.id, o.people]), [[a.id, 5]]);
  assert.equal(mine.total_people, 5);
  assert.equal(mine.role, 'ADMIN');
  for (const person of [lider, musico, outsider, b.who.admin]) assert.deepEqual(await myChurches(person), []);
});

test('organization_church: só para a equipe do ministério', async () => {
  const expected = { id: church, name: `Igreja Exemplo ${run}` };
  assert.deepEqual(await churchOf(admin, a.id), { ...expected, is_church_admin: true });
  for (const person of [lider, musico]) assert.deepEqual(await churchOf(person, a.id), { ...expected, is_church_admin: false });
  for (const person of [outsider, b.who.admin]) assert.equal(await churchOf(person, a.id), null);
  assert.equal(await churchOf(b.who.admin, b.id), null);
});

test('nada direto pela API e visitante sem login não executa nada', async () => {
  for (const person of [admin, musico, outsider]) {
    for (const table of ['churches', 'church_admins']) {
      denied(await person.select(table));
      denied(await person.insert(table, table === 'churches' ? { name: 'x' } : { church_id: church, user_id: person.userId }));
      denied(await person.remove(table, table === 'churches' ? `id=eq.${church}` : `church_id=eq.${church}`));
    }
    assert.ok((await person.select('church_codes')).status >= 400);
    denied(await person.update('organizations', `id=eq.${a.id}`, { church_id: null }));
  }
  for (const [name, args] of [
    ['create_church', { p_name: 'x', p_organization_id: null }], ['my_churches', {}],
    ['organization_church', { p_organization_id: a.id }], ['preview_church', { p_code: code }],
    ['join_church', { p_organization_id: a.id, p_code: code }], ['leave_church', { p_organization_id: a.id }],
    ['delete_church', { p_church_id: church }], ['revoke_church_admin_invites', { p_church_id: church }], ['reset_church_code', { p_church_id: church }], ['church_admin_list', { p_church_id: church }],
    ['create_church_admin_invite', { p_church_id: church, p_role: 'ADMIN' }],
    ['preview_church_admin_invite', { p_code: code }], ['accept_church_admin_invite', { p_code: code }],
    ['remove_church_admin', { p_church_id: church, p_user_id: admin.userId }],
    ['set_church_admin_role', { p_church_id: church, p_user_id: admin.userId, p_role: 'MEMBER' }],
  ]) denied(await client(null).rpc(name, args));
  assert.equal(churchId(a.id), church);
});

test('entrar: conferir o nome, só o administrador, e o total sem repetir pessoas', async () => {
  const other = b.who.admin;
  assert.equal(ok(await other.rpc('preview_church', { p_code: `${code.slice(0, 5)}-${code.slice(5)}`.toLowerCase() })),
    `Igreja Exemplo ${run}`);
  for (const person of [b.who.lider, b.who.musico, outsider, admin]) {
    fails(await person.rpc('join_church', { p_organization_id: b.id, p_code: code }), /not_allowed/);
  }
  assert.equal(ok(await other.rpc('join_church', { p_organization_id: b.id, p_code: code })), church);
  assert.equal(churchId(b.id), '');
  ok(await admin.rpc('approve_church_request', { p_church_id: church, p_organization_id: b.id }));
  fails(await other.rpc('join_church', { p_organization_id: b.id, p_code: code }), /already_in_church/);

  // Músico do primeiro também no segundo (conta uma vez); cadastro sem conta em cada um conta nos dois.
  const inviteB = b.code;
  ok(await musico.rpc('join_organization', { p_code: inviteB }));
  for (const [boss, ministry] of [[admin, a], [other, b]]) {
    ok(await boss.insert('members', { ...ministry.org, name: 'Sem Conta' }));
  }
  const gone = ok(await admin.insert('members', { ...a.org, name: 'Saiu' }))[0];
  sql(`update public.members set removed_at = now() where id = '${gone.id}'`);

  const [mine] = await myChurches(admin);
  const people = Object.fromEntries(mine.organizations.map((o) => [o.id, o.people]));
  assert.deepEqual(people, { [a.id]: 6, [b.id]: 7 });
  assert.equal(mine.total_people, 12);
});

test('o responsável não vê nada de dentro dos ministérios', async () => {
  // Responsável que não é do ministério B.
  assert.equal((await myChurches(admin))[0].organizations.length, 2);
  await b.event({ date: day(5), status: 'PUBLISHED' });
  for (const table of ['members', 'events', 'event_members', 'songs', 'setlist_songs', 'organization_invites']) {
    nothing(await admin.select(table, `&organization_id=eq.${b.id}`));
  }
  nothing(await admin.select('organizations', `&id=eq.${b.id}`));
  assert.equal(await churchOf(admin, b.id), null);
  fails(await admin.rpc('delete_organization', { p_organization_id: b.id, p_confirm_name: 'x' }), /not_allowed/);
  fails(await admin.rpc('regenerate_invite_code', { p_organization_id: b.id }), /not_allowed/);
});

test('sair: administrador do ministério ou responsável; mais ninguém', async () => {
  for (const person of [b.who.lider, b.who.musico, outsider, lider]) {
    fails(await person.rpc('leave_church', { p_organization_id: b.id }), /not_allowed/);
  }
  assert.equal(churchId(b.id), church);
  ok(await admin.rpc('leave_church', { p_organization_id: b.id }));
  assert.equal(churchId(b.id), '');
  // Depois de desligado, o responsável não manda mais nele.
  fails(await admin.rpc('leave_church', { p_organization_id: b.id }), /not_allowed/);
  await link(b.who.admin, b.id, code, admin);
  ok(await b.who.admin.rpc('leave_church', { p_organization_id: b.id }));
  assert.equal(churchId(b.id), '');
  ok(await b.who.admin.rpc('leave_church', { p_organization_id: b.id }));
  assert.equal(ok(await b.who.admin.select('members', `&organization_id=eq.${b.id}`)).length, 7);
});

test('código novo: só o responsável, e o antigo para de valer', async () => {
  for (const person of [lider, musico, b.who.admin, outsider]) {
    fails(await person.rpc('reset_church_code', { p_church_id: church }), /not_allowed/);
  }
  const next = ok(await admin.rpc('reset_church_code', { p_church_id: church }));
  assert.notEqual(next, code);
  assert.match(next, /^[A-HJ-NP-Z2-9]{10}$/);
  assert.equal((await myChurches(admin))[0].code, next);
  assert.equal(ok(await outsider.rpc('preview_church', { p_code: code })), null);
  assert.equal(ok(await b.who.admin.rpc('join_church', { p_organization_id: b.id, p_code: code })), null);
  assert.equal(churchId(b.id), '');
  code = next;
});

test('códigos errados: 10 por hora, contando convite de ministério e igreja', async () => {
  const other = b.who.admin;
  forget(other);
  for (let i = 0; i < 4; i++) assert.equal(ok(await other.rpc('preview_church', { p_code: `ERRADO${i}` })), null);
  for (let i = 0; i < 3; i++) assert.equal(ok(await other.rpc('join_church', { p_organization_id: b.id, p_code: null })), null);
  for (let i = 0; i < 3; i++) assert.equal(ok(await other.rpc('join_organization', { p_code: 'AAAAAAAA' })).error, 'invalid_code');
  fails(await other.rpc('preview_church', { p_code: code }), /too_many_attempts/);
  fails(await other.rpc('join_church', { p_organization_id: b.id, p_code: code }), /too_many_attempts/);
  assert.equal(churchId(b.id), '');
  sql(`update private.invite_attempts set attempted_at = now() - interval '2 hours' where user_id = '${other.userId}'`);
  assert.equal(ok(await other.rpc('join_church', { p_organization_id: b.id, p_code: code })), church);
  ok(await admin.rpc('approve_church_request', { p_church_id: church, p_organization_id: b.id }));
});

const invite = async (person, p_role = 'ADMIN', id = church) => ok(await person.rpc('create_church_admin_invite', { p_church_id: id, p_role }));
const setRole = (person, user, p_role, id = church) => person.rpc('set_church_admin_role', { p_church_id: id, p_user_id: user, p_role });
const roleOf = (user, id = church) => sql(`select role from public.church_admins where church_id = '${id}' and user_id = '${user}'`);
const preview = async (person, p_code) => ok(await person.rpc('preview_church_admin_invite', { p_code }));
const accept = async (person, p_code) => ok(await person.rpc('accept_church_admin_invite', { p_code }));
const admins = async (person, id = church) => ok(await person.rpc('church_admin_list', { p_church_id: id }));
const remove = (person, user, id = church) => person.rpc('remove_church_admin', { p_church_id: id, p_user_id: user });

test('convite de responsável: secretária sem ministério, uso único e sem dados pessoais', async () => {
  const secretary = await signUp('secretaria');
  const late = await signUp('atrasada');
  for (const person of [lider, musico, outsider, b.who.admin, secretary]) {
    for (const name of ['church_admin_list', 'create_church_admin_invite']) {
      fails(await person.rpc(name, { p_church_id: church, ...(name === 'church_admin_list' ? {} : { p_role: 'ADMIN' }) }), /not_allowed/);
    }
    fails(await remove(person, admin.userId), /not_allowed/);
    fails(await setRole(person, admin.userId, 'MEMBER'), /not_allowed/);
  }
  for (const p_role of ['DONO', '', null]) {
    fails(await admin.rpc('create_church_admin_invite', { p_church_id: church, p_role }), /invalid_role/);
  }

  const token = await invite(admin);
  assert.match(token, /^[A-HJ-NP-Z2-9]{12}$/);
  assert.equal(sql(`select count(*) from private.church_admin_invites where code_hash = sha256(convert_to('${token}', 'UTF8'))`), '1');
  assert.doesNotMatch(sql('select row_to_json(i) from private.church_admin_invites i'), new RegExp(token));
  // O convite de responsável não serve para ligar ministério, nem o contrário.
  assert.equal(ok(await secretary.rpc('preview_church', { p_code: token })), null);
  assert.equal(await preview(secretary, code), null);
  assert.equal(await accept(secretary, code), null);

  assert.deepEqual(await preview(secretary, ` ${token.slice(0, 6).toLowerCase()}-${token.slice(6)} `),
    { name: `Igreja Exemplo ${run}`, role: 'ADMIN' });
  // Quem já é responsável não gasta o convite.
  assert.equal(await accept(admin, token), church);
  assert.equal(await accept(secretary, token), church);
  assert.equal(await preview(late, token), null);
  assert.equal(await accept(late, token), null);
  assert.deepEqual(await myChurches(late), []);

  const list = await admins(secretary);
  assert.deepEqual(Object.keys(list), ['admins']);
  assert.deepEqual(list.admins.map((p) => [p.user_id, p.name, p.is_me]).sort(),
    [[admin.userId, list.admins.find((p) => p.user_id === admin.userId).name, false], [secretary.userId, 'Teste secretaria', true]].sort());
  assert.deepEqual(Object.keys(list.admins[0]).sort(), ['is_me', 'name', 'role', 'user_id']);
  assert.doesNotMatch(JSON.stringify(list), /@/);

  // Sem ministério nenhum: vê a igreja com nomes e quantidades, e nada de dentro.
  const [mine] = await myChurches(secretary);
  assert.equal(mine.code, code);
  assert.equal(mine.organizations.length, 2);
  assert.equal(mine.total_people, 12);
  for (const table of ['organizations', 'members', 'events', 'songs']) nothing(await secretary.select(table));
  assert.equal(await churchOf(secretary, a.id), null);
  // Pode desligar um ministério; o administrador dele liga de novo com o código.
  ok(await secretary.rpc('leave_church', { p_organization_id: b.id }));
  assert.equal(churchId(b.id), '');
  forget(b.who.admin);
  await link(b.who.admin, b.id, code, admin);

  // Exclui a própria conta mesmo sem ministério; a igreja continua.
  const pending = await invite(secretary);
  ok(await secretary.rpc('delete_my_account', { p_confirm_email: secretary.email }));
  assert.deepEqual((await admins(admin)).admins.map((p) => p.user_id), [admin.userId]);
  assert.equal(await preview(late, pending), null);
});

test('convite vencido, limite de convites e de tentativas', async () => {
  const guest = await signUp('convidada');
  const old = await invite(admin);
  sql(`update private.church_admin_invites set expires_at = now() - interval '1 second'`);
  assert.equal(await preview(guest, old), null);
  assert.equal(await accept(guest, old), null);

  const tokens = [];
  for (let i = 0; i < 11; i++) tokens.push(await invite(admin));
  assert.equal(sql(`select count(*) from private.church_admin_invites where church_id = '${church}'`), '10');
  assert.equal(await preview(guest, tokens[0]), null);

  forget(guest);
  for (let i = 0; i < 5; i++) assert.equal(await preview(guest, `ERRADO${i}`), null);
  for (let i = 0; i < 5; i++) assert.equal(await accept(guest, null), null);
  fails(await guest.rpc('preview_church_admin_invite', { p_code: tokens[10] }), /too_many_attempts/);
  fails(await guest.rpc('accept_church_admin_invite', { p_code: tokens[10] }), /too_many_attempts/);
  fails(await guest.rpc('preview_church', { p_code: code }), /too_many_attempts/);
  forget(guest);
  assert.equal(await accept(guest, tokens[10]), church);
  ok(await remove(guest, guest.userId));
});

test('tirar responsável: a si mesmo ou outro, nunca o último, e sem voltar pelo próprio convite', async () => {
  const second = await signUp('segunda');
  fails(await remove(admin, admin.userId), /last_church_admin/);
  fails(await remove(admin, second.userId), /not_allowed/);
  assert.equal(await accept(second, await invite(admin)), church);

  const kept = await invite(second);
  ok(await remove(admin, second.userId));
  assert.deepEqual(await myChurches(second), []);
  assert.equal(await accept(second, kept), null);

  assert.equal(await accept(second, await invite(admin)), church);
  ok(await remove(second, admin.userId));
  assert.deepEqual(await myChurches(admin), []);
  assert.equal(await accept(admin, await invite(second)), church);
  ok(await remove(second, second.userId));
  assert.deepEqual((await admins(admin)).admins.map((p) => p.user_id), [admin.userId]);
});

test('MEMBER: vê a igreja e o código, e não muda nada nem sobe o próprio papel', async () => {
  const helper = await signUp('membro-igreja');
  const extra = await signUp('outro-membro');
  // Convites que a pessoa criou como ADMIN morrem quando ela é rebaixada.
  assert.equal(await accept(helper, await invite(admin)), church);
  const kept = await invite(helper);
  ok(await setRole(admin, helper.userId, 'MEMBER'));
  assert.equal(roleOf(helper.userId), 'MEMBER');
  assert.equal(await preview(extra, kept), null);

  const [mine] = await myChurches(helper);
  assert.deepEqual([mine.role, mine.code, mine.total_people, mine.organizations.length], ['MEMBER', code, 12, 2]);
  const list = (await admins(helper)).admins;
  assert.deepEqual(list.map((p) => [p.user_id, p.role, p.is_me]),
    [[admin.userId, 'ADMIN', false], [helper.userId, 'MEMBER', true]]);
  assert.equal(await churchOf(helper, a.id), null);
  for (const table of ['organizations', 'members', 'events', 'songs']) nothing(await helper.select(table));

  for (const p_role of ['ADMIN', 'MEMBER']) {
    fails(await helper.rpc('create_church_admin_invite', { p_church_id: church, p_role }), /not_allowed/);
    fails(await setRole(helper, helper.userId, p_role), /not_allowed/);
    fails(await setRole(helper, admin.userId, p_role), /not_allowed/);
  }
  fails(await remove(helper, admin.userId), /not_allowed/);
  fails(await helper.rpc('reset_church_code', { p_church_id: church }), /not_allowed/);
  for (const ministry of [a, b]) fails(await helper.rpc('leave_church', { p_organization_id: ministry.id }), /not_allowed/);
  assert.deepEqual([churchId(a.id), churchId(b.id)], [church, church]);

  // Direto na tabela, pelo próprio convite antigo ou por um convite ADMIN novo: nada muda.
  denied(await helper.update('church_admins', `user_id=eq.${helper.userId}`, { role: 'ADMIN' }));
  denied(await helper.insert('church_admins', { church_id: church, user_id: helper.userId, role: 'ADMIN' }));
  assert.equal(await accept(helper, kept), null);
  forget(helper);
  const forOther = await invite(admin, 'ADMIN');
  assert.equal(await accept(helper, forOther), church);
  assert.equal(roleOf(helper.userId), 'MEMBER');
  assert.deepEqual(await preview(extra, forOther), { name: `Igreja Exemplo ${run}`, role: 'ADMIN' });
  // Saindo e voltando pelo convite antigo, também não.
  ok(await remove(helper, helper.userId));
  assert.equal(await accept(helper, kept), null);
  assert.equal(await accept(helper, await invite(admin, 'MEMBER')), church);
  assert.equal(roleOf(helper.userId), 'MEMBER');
});

test('VIEWER: só vê, não recebe o código por nenhum caminho e não sobe de papel', async () => {
  const viewer = await signUp('visualizador');
  const token = await invite(admin, 'VIEWER');
  assert.deepEqual(await preview(viewer, token), { name: `Igreja Exemplo ${run}`, role: 'VIEWER' });
  assert.equal(await accept(viewer, token), church);

  const [mine] = await myChurches(viewer);
  assert.deepEqual([mine.role, mine.code, mine.total_people, mine.organizations.length], ['VIEWER', null, 12, 2]);
  assert.ok('code' in mine);
  assert.equal((await admins(viewer)).admins.find((p) => p.is_me).role, 'VIEWER');
  for (const p_role of ['ADMIN', 'MEMBER', 'VIEWER']) {
    fails(await viewer.rpc('create_church_admin_invite', { p_church_id: church, p_role }), /not_allowed/);
    fails(await setRole(viewer, viewer.userId, p_role), /not_allowed/);
  }
  fails(await remove(viewer, admin.userId), /not_allowed/);
  fails(await viewer.rpc('reset_church_code', { p_church_id: church }), /not_allowed/);
  fails(await viewer.rpc('leave_church', { p_organization_id: a.id }), /not_allowed/);
  for (const table of ['churches', 'church_admins']) denied(await viewer.select(table));
  assert.ok((await viewer.select('church_codes')).status >= 400);
  for (const table of ['organizations', 'members', 'events', 'songs']) nothing(await viewer.select(table));
  // Nenhuma resposta a que tem acesso traz o código.
  for (const body of [mine, await admins(viewer), await churchOf(viewer, a.id), await preview(viewer, await invite(admin, 'VIEWER'))]) {
    assert.doesNotMatch(JSON.stringify(body), new RegExp(code));
  }
  assert.equal(await accept(viewer, await invite(admin, 'ADMIN')), church);
  assert.equal(roleOf(viewer.userId), 'VIEWER');

  // Um ADMIN muda o papel nos três sentidos.
  ok(await setRole(admin, viewer.userId, 'MEMBER'));
  assert.equal((await myChurches(viewer))[0].code, code);
  ok(await setRole(admin, viewer.userId, 'VIEWER'));
  assert.equal((await myChurches(viewer))[0].code, null);
  ok(await remove(viewer, viewer.userId));
  assert.deepEqual(await myChurches(viewer), []);
});

test('o último ADMIN não sai nem é rebaixado, mesmo havendo MEMBER', async () => {
  fails(await setRole(admin, admin.userId, 'MEMBER'), /last_church_admin/);
  fails(await remove(admin, admin.userId), /last_church_admin/);
  fails(await setRole(admin, admin.userId, 'DONO'), /invalid_role/);
  fails(await setRole(admin, outsider.userId, 'ADMIN'), /not_allowed/);
  // Confirmar o mesmo papel não apaga os convites de quem continua ADMIN.
  const pending = await invite(admin, 'MEMBER');
  ok(await setRole(admin, admin.userId, 'ADMIN'));
  assert.equal((await preview(outsider, pending)).role, 'MEMBER');
  forget(outsider);
});

test('excluir a conta: com outro ADMIN a igreja continua; sem ADMIN ela é desfeita, sem promover ninguém', async () => {
  for (const panel of [false, true]) {
    const boss = await signUp(`pastora-${panel}`);
    const other = await signUp(`co-pastor-${panel}`);
    const helper = await signUp(`ajudante-${panel}`);
    const viewer = await signUp(`so-olha-${panel}`);
    const ministry = await signUp(`lider-proprio-${panel}`);
    const org = ok(await ministry.rpc('create_organization', { p_name: `Solto ${panel} ${run}` }));
    ok(await ministry.insert('songs', { organization_id: org, title: 'Fica', artist: 'Fictício', default_key: 'C' }));
    const id = ok(await boss.rpc('create_church', { p_name: `Sem herdeiro ${run}`, p_organization_id: null }));
    assert.equal((await admins(boss, id)).admins[0].name, `Teste pastora-${panel}`);
    for (const [person, role] of [[other, 'ADMIN'], [helper, 'MEMBER'], [viewer, 'VIEWER']]) {
      assert.equal(await accept(person, await invite(boss, role, id)), id);
    }
    const churchCode = (await myChurches(boss))[0].code;
    await link(ministry, org, churchCode, boss);
    const pending = await invite(other, 'ADMIN', id);

    const erase = async (person) => (panel
      ? sql(`delete from auth.users where id = '${person.userId}'`)
      : ok(await person.rpc('delete_my_account', { p_confirm_email: person.email })));
    await erase(boss);
    assert.equal(churchId(org), id);
    assert.deepEqual([roleOf(helper.userId, id), roleOf(viewer.userId, id)], ['MEMBER', 'VIEWER']);
    await erase(other);
    assert.equal(sql(`select count(*) from public.churches where id = '${id}'`), '0');
    assert.equal(sql(`select (select count(*) from public.church_admins where church_id = '${id}')
      + (select count(*) from private.church_codes where church_id = '${id}')
      + (select count(*) from private.church_admin_invites where church_id = '${id}')`), '0');
    for (const person of [helper, viewer]) assert.deepEqual(await myChurches(person), []);
    assert.equal(churchId(org), '');
    assert.equal(ok(await ministry.select('members', `&organization_id=eq.${org}`)).length, 1);
    assert.equal(ok(await ministry.select('songs', `&organization_id=eq.${org}`)).length, 1);
    assert.equal(await preview(ministry, pending), null);
  }
});

test('cancelar os convites pendentes: só ADMIN, e só os da própria igreja', async () => {
  const boss = await signUp('cancela');
  const helper = await signUp('cancela-membro');
  const viewer = await signUp('cancela-olha');
  const guest = await signUp('cancela-convidada');
  const other = ok(await boss.rpc('create_church', { p_name: `Cancela ${run}`, p_organization_id: null }));
  for (const [person, role] of [[helper, 'MEMBER'], [viewer, 'VIEWER']]) {
    assert.equal(await accept(person, await invite(boss, role, other)), other);
  }
  const pending = [await invite(boss, 'ADMIN', other), await invite(boss, 'MEMBER', other)];
  const kept = await invite(admin);

  for (const person of [helper, viewer, guest, admin]) {
    fails(await person.rpc('revoke_church_admin_invites', { p_church_id: other }), /not_allowed/);
  }
  assert.equal((await preview(guest, pending[0])).role, 'ADMIN');
  ok(await boss.rpc('revoke_church_admin_invites', { p_church_id: other }));
  forget(guest);
  for (const token of pending) {
    assert.equal(await preview(guest, token), null);
    assert.equal(await accept(guest, token), null);
  }
  assert.equal((await preview(guest, kept)).role, 'ADMIN');
  assert.equal((await admins(boss, other)).admins.length, 3);
  // Depois de cancelar, um convite novo vale normalmente.
  assert.equal(await accept(guest, await invite(boss, 'VIEWER', other)), other);
});

test('apagar a igreja: só ADMIN dela; os ministérios ficam inteiros e soltos', async () => {
  const boss = await signUp('apaga-igreja');
  const helper = await signUp('apaga-membro');
  const viewer = await signUp('apaga-olha');
  const ministry = await signUp('apaga-ministerio');
  const org = ok(await ministry.rpc('create_organization', { p_name: `Inteiro ${run}` }));
  ok(await ministry.insert('songs', { organization_id: org, title: 'Fica', artist: 'Fictício', default_key: 'C' }));
  const id = ok(await boss.rpc('create_church', { p_name: `Apagada ${run}`, p_organization_id: null }));
  for (const [person, role] of [[helper, 'MEMBER'], [viewer, 'VIEWER']]) {
    assert.equal(await accept(person, await invite(boss, role, id)), id);
  }
  const churchCode = (await myChurches(boss))[0].code;
  await link(ministry, org, churchCode, boss);
  const pending = await invite(boss, 'ADMIN', id);
  const counts = () => sql(`select (select count(*) from public.members where organization_id = '${org}')
    || '/' || (select count(*) from public.songs where organization_id = '${org}')`);
  const before = counts();

  for (const person of [helper, viewer, ministry, outsider, admin]) {
    fails(await person.rpc('delete_church', { p_church_id: id }), /not_allowed/);
  }
  fails(await boss.rpc('delete_church', { p_church_id: null }), /not_allowed/);
  assert.equal(churchId(org), id);

  ok(await boss.rpc('delete_church', { p_church_id: id }));
  assert.equal(churchId(org), '');
  assert.equal(counts(), before);
  assert.equal(await churchOf(ministry, org), null);
  assert.equal(sql(`select (select count(*) from public.churches where id = '${id}')
    + (select count(*) from public.church_admins where church_id = '${id}')
    + (select count(*) from private.church_codes where church_id = '${id}')
    + (select count(*) from private.church_admin_invites where church_id = '${id}')`), '0');
  for (const person of [boss, helper, viewer]) assert.deepEqual(await myChurches(person), []);
  assert.equal(ok(await ministry.rpc('preview_church', { p_code: churchCode })), null);
  assert.equal(await preview(ministry, pending), null);
  fails(await boss.rpc('delete_church', { p_church_id: id }), /not_allowed/);
  // As outras igrejas não são tocadas.
  assert.equal((await myChurches(admin))[0].id, church);
});

test('limite de 5 igrejas por conta', async () => {
  const many = await signUp('muitas');
  for (let i = 0; i < 5; i++) ok(await many.rpc('create_church', { p_name: `Vazia ${i}`, p_organization_id: null }));
  fails(await many.rpc('create_church', { p_name: 'Sexta', p_organization_id: null }), /church_limit/);
  const list = await myChurches(many);
  assert.equal(list.length, 5);
  assert.deepEqual([list[0].organizations, list[0].total_people], [[], 0]);
});

test('rodar o arquivo de novo não muda nada, e o conferir dá true', async () => {
  const snapshot = () => sql(`select (select count(*) from public.churches) || '/' || (select count(*) from public.church_admins)
    || '/' || (select string_agg(code, ',' order by code) from private.church_codes)
    || '/' || (select count(*) from public.organizations where church_id is not null)`);
  const before = snapshot();
  migrate();
  assert.equal(snapshot(), before);
  const rows = psql(file('../conferir.sql')).trim().split('\n');
  assert.ok(rows.includes('34. igreja acima dos ministérios (arquivo 002200)|t'), rows.join('\n'));
});

test('excluir a conta do último responsável desfaz a igreja', async () => {
  // Responsável sem ministério nenhum, e um ministério ligado à igreja dele.
  const boss = await signUp('pastor-sai');
  const theirs = ok(await boss.rpc('create_church', { p_name: `Passageira ${run}`, p_organization_id: null }));
  const theirCode = (await myChurches(boss))[0].code;
  ok(await b.who.admin.rpc('leave_church', { p_organization_id: b.id }));
  forget(b.who.admin);
  await link(b.who.admin, b.id, theirCode, boss);

  ok(await boss.rpc('delete_my_account', { p_confirm_email: boss.email }));
  assert.equal(sql(`select count(*) from public.churches where id = '${theirs}'`), '0');
  assert.equal(sql(`select count(*) from private.church_codes where church_id = '${theirs}'`), '0');
  assert.equal(churchId(b.id), '');
  assert.equal(await churchOf(b.who.admin, b.id), null);
  assert.equal(ok(await outsider.rpc('preview_church', { p_code: theirCode })), null);
  assert.equal(ok(await b.who.admin.select('members', `&organization_id=eq.${b.id}`)).length, 7);
});

test('exclusão de conta de quem é da equipe e responsável; apagar ministério mantém a igreja', async () => {
  ok(await admin.rpc('set_member_role', { p_member_id: musico2.memberId, p_role: 'ADMIN' }));
  // Pelo painel (sem delete_my_account), a igreja também é desfeita.
  ok(await musico2.rpc('leave_church', { p_organization_id: a.id }));
  const theirs = ok(await musico2.rpc('create_church', { p_name: 'Do painel', p_organization_id: a.id }));
  sql(`delete from auth.users where id = '${musico2.userId}'`);
  assert.equal(sql(`select count(*) from public.churches where id = '${theirs}'`), '0');
  assert.equal(churchId(a.id), '');

  ok(await admin.rpc('delete_organization', { p_organization_id: a.id, p_confirm_name: sql(`select name from public.organizations where id = '${a.id}'`) }));
  const [mine] = await myChurches(admin);
  assert.deepEqual([mine.id, mine.organizations, mine.total_people], [church, [], 0]);
});
