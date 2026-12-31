// Ministro do dia e permissões de músicas (migração 002800). Só o Supabase local.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { before, test } from 'node:test';
import { buildChurch, client, day, denied, fails, nothing, ok, sql } from './apoio.mjs';

// Na ordem do README: quem roda de novo o 002800 roda o 002900 em seguida.
const migrate = () => {
  for (const file of ['20261228002800_ministro_e_permissoes.sql', '20261228002900_ministro_depois_do_inicio.sql']) {
    execFileSync(
      'docker',
      ['exec', '-i', 'supabase_db_4worship', 'psql', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'],
      { input: readFileSync(new URL(`../migrations/${file}`, import.meta.url)), stdio: ['pipe', 'ignore', 'pipe'] });
  }
};

let c;
let org;
let song;
let ministro; // músico, ministro do dia
let comum; // músico sem permissão
let autorizado; // músico que recebe permissões

before(async () => {
  migrate();
  migrate(); // pode rodar de novo
  c = await buildChurch('permissoes');
  org = { organization_id: c.id };
  ({ musico: ministro, musico2: comum, musico3: autorizado } = c.who);
  song = ok(await c.who.admin.select('songs', `&organization_id=eq.${c.id}`))[0];
});

/** Culto com o músico como ministro do dia e uma música no repertório. */
const culto = (fields = {}) =>
  c.event({ date: day(3), status: 'PUBLISHED', leader_member_id: ministro.memberId, leader_name: 'Ministro', ...fields },
    [[comum, 'Baixo']]);
const setlist = async (who, event) =>
  ok(await who.select('setlist_songs', `&event_id=eq.${event.id}&order=position`));
const add = (who, event, fields = {}) =>
  who.insert('setlist_songs', { ...org, event_id: event.id, song_id: song.id, assigned_key: 'D', position: 5, ...fields });
const save = (who, event, expected, order, added = []) =>
  who.rpc('save_setlist', { p_event_id: event.id, p_expected: expected, p_order: order, p_new: added });
const give = (who, member, songs, list) =>
  who.rpc('set_member_permissions', { p_member_id: member.memberId, p_songs: songs, p_setlist: list });

/** Tudo o que se faz com o repertório de um culto. */
async function edits(who, event) {
  const first = (await setlist(who, event))[0];
  const id = randomUUID();
  ok(await save(who, event, [first.id], [id, first.id], [{ id, song_id: song.id, assigned_key: 'A' }]));
  ok(await save(who, event, [id, first.id], [first.id, id]));
  assert.equal(ok(await who.update('setlist_songs', `id=eq.${id}`,
    { assigned_key: 'B', lead_singer_member_id: who.memberId, custom_notes: 'Começa só com voz' })).length, 1);
  assert.equal(ok(await who.remove('setlist_songs', `id=eq.${id}`)).length, 1);
  const added = ok(await add(who, event))[0];
  ok(await save(who, event, [first.id, added.id], [first.id]));
}

async function refused(who, event) {
  const [line] = await setlist(c.who.admin, event);
  denied(await add(who, event));
  denied(await save(who, event, [line.id], [line.id]));
  nothing(await who.update('setlist_songs', `id=eq.${line.id}`, { assigned_key: 'F' }));
  nothing(await who.remove('setlist_songs', `id=eq.${line.id}`));
  assert.deepEqual(await setlist(c.who.admin, event), [line]);
}

test('ministro do dia mexe nas músicas do culto dele, publicado ou rascunho', async () => {
  for (const status of ['PUBLISHED', 'DRAFT']) {
    const event = await culto({ status });
    assert.equal(ok(await ministro.select('events', `&id=eq.${event.id}`)).length, 1);
    assert.equal(ok(await ministro.select('event_members', `&event_id=eq.${event.id}`)).length, 1);
    await edits(ministro, event);
  }
});

test('ministro do dia não mexe no culto, na equipe nem no repertório dos outros', async () => {
  const draft = await culto({ status: 'DRAFT' });
  nothing(await ministro.update('events', `id=eq.${draft.id}`, { status: 'PUBLISHED' }));
  nothing(await ministro.update('events', `id=eq.${draft.id}`, { title: 'Outro', leader_member_id: comum.memberId }));
  nothing(await ministro.remove('events', `id=eq.${draft.id}`));
  denied(await ministro.insert('event_members', { ...org, event_id: draft.id, member_id: autorizado.memberId, instrument: 'Voz' }));
  nothing(await ministro.remove('event_members', `id=eq.${draft.lines[0]}`));
  nothing(await ministro.select('roster_private', `&organization_id=eq.${c.id}&member_id=eq.${comum.memberId}`));
  // Não cadastra música: só usa o repertório.
  denied(await ministro.insert('songs', { ...org, title: 'Nova', artist: 'Fictício', default_key: 'C' }));
  nothing(await ministro.update('songs', `id=eq.${song.id}`, { title: 'Outro' }));

  // Quem não é o ministro não vê o rascunho nem mexe no publicado.
  nothing(await comum.select('events', `&id=eq.${draft.id}`));
  nothing(await comum.select('setlist_songs', `&event_id=eq.${draft.id}`));
  denied(await add(comum, draft));
  await refused(comum, await culto());
  // Nem o ministro no culto de outra pessoa.
  await refused(ministro, await culto({ leader_member_id: comum.memberId }));
});

test('culto começado ou concluído: liderança e ministro do dia', async () => {
  ok(await give(c.who.admin, autorizado, false, true));
  for (const event of [await culto({ date: day(-1) }), await culto({ status: 'COMPLETED' })]) {
    // Primeiro a recusa: ela confere que o repertório tem só a música inicial.
    await refused(autorizado, event);
    ok(await add(ministro, event));
    ok(await add(c.who.lider, event));
  }
  ok(await give(c.who.admin, autorizado, false, false));
});

test('permissões: só ADMIN e líder dão, só para músico com conta', async () => {
  for (const who of [comum, autorizado, ministro]) {
    denied(await give(who, who, true, true));
    denied(await who.insert('member_permissions', { ...org, member_id: who.memberId, can_edit_songs: true }));
  }
  ok(await give(c.who.lider, autorizado, true, false));
  denied(await autorizado.update('member_permissions', `member_id=eq.${autorizado.memberId}`, { can_edit_setlist: true }));
  denied(await autorizado.remove('member_permissions', `member_id=eq.${autorizado.memberId}`));
  denied(await autorizado.update('members', `id=eq.${autorizado.memberId}`, { role: 'ADMIN' }));
  fails(await give(c.who.admin, c.who.lider, true, true), /not_musician/);
  const semConta = ok(await c.who.admin.insert('members', { ...org, name: 'Sem Conta' }))[0];
  fails(await give(c.who.admin, { memberId: semConta.id }, true, true), /member_without_account/);
  denied(await give(c.who.admin, { memberId: randomUUID() }, true, true));

  // Cada um vê a própria; a liderança vê todas; de fora, nada.
  const query = `&organization_id=eq.${c.id}`;
  assert.equal(ok(await c.who.lider.select('member_permissions', query)).length, 1);
  assert.equal(ok(await autorizado.select('member_permissions', query)).length, 1);
  nothing(await comum.select('member_permissions', query));
  const fora = await buildChurch('permissoes-fora');
  nothing(await fora.who.admin.select('member_permissions', query));
  denied(await give(fora.who.admin, autorizado, true, true));
  denied(await client().select('member_permissions'));
  ok(await give(c.who.admin, autorizado, false, false));
  nothing(await c.who.admin.select('member_permissions', query));
});

test('cadastrar e editar músicas: sem arquivar nem excluir, e sem mexer nas escalas', async () => {
  ok(await give(c.who.admin, autorizado, true, false));
  const nova = ok(await autorizado.insert('songs', { ...org, title: 'Nova', artist: 'Fictício', default_key: 'C' }))[0];
  assert.equal(ok(await autorizado.update('songs', `id=eq.${nova.id}`, { default_key: 'D', bpm: 80 })).length, 1);
  denied(await autorizado.update('songs', `id=eq.${nova.id}`, { archived_at: new Date().toISOString() }));
  nothing(await autorizado.remove('songs', `id=eq.${nova.id}`));
  ok(await c.who.admin.update('songs', `id=eq.${nova.id}`, { archived_at: new Date().toISOString() }));
  nothing(await autorizado.update('songs', `id=eq.${nova.id}`, { archived_at: null }));
  await refused(autorizado, await culto());
});

test('montar o repertório: só escalas publicadas, sem mexer no repertório do ministério', async () => {
  ok(await give(c.who.admin, autorizado, false, true));
  await edits(autorizado, await culto());
  const draft = await culto({ status: 'DRAFT' });
  nothing(await autorizado.select('events', `&id=eq.${draft.id}`));
  denied(await add(autorizado, draft));
  denied(await autorizado.insert('songs', { ...org, title: 'Outra', artist: 'Fictício', default_key: 'C' }));
  nothing(await autorizado.update('events', `organization_id=eq.${c.id}`, { title: 'Outro' }));
});

test('a permissão acaba ao mudar de função, sair ou ser removido', async () => {
  const count = (id) => sql(`select count(*) from public.member_permissions where member_id = '${id}'`);
  ok(await give(c.who.admin, autorizado, true, true));
  ok(await c.who.admin.rpc('set_member_role', { p_member_id: autorizado.memberId, p_role: 'TEAM_LEADER' }));
  assert.equal(count(autorizado.memberId), '0');
  ok(await c.who.admin.rpc('set_member_role', { p_member_id: autorizado.memberId, p_role: 'MUSICIAN' }));
  await refused(autorizado, await culto());

  ok(await give(c.who.admin, autorizado, true, true));
  ok(await autorizado.rpc('leave_organization', { p_organization_id: c.id }));
  assert.equal(count(autorizado.memberId), '0');

  ok(await give(c.who.admin, comum, true, true));
  ok(await comum.rpc('delete_my_account', { p_confirm_email: comum.email }));
  assert.equal(count(comum.memberId), '0');
});
