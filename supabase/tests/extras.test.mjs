// Avisos, aniversários e fotos (migração 001300). Só o Supabase local.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { buildChurch, client, denied, fails, key, nothing, ok, signUp, sql, url } from './apoio.mjs';

const { id: orgId, code, who, event } = await buildChurch('extras');
const { admin, lider, musico, musico2, musico3 } = who;
const fora = await buildChurch('extras-fora');
const org = { organization_id: orgId };

const JPEG = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAA//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AN//Z', 'base64');
const storage = async (person, method, path, body, type = 'image/jpeg') => {
  const headers = { apikey: key };
  if (person?.token) headers.Authorization = `Bearer ${person.token}`;
  if (body) headers['Content-Type'] = type;
  const res = await fetch(`${url}/storage/v1/${path}`, { method, headers, body });
  return { status: res.status, body: await res.json().catch(() => null) };
};
const upload = (person, name, bytes = JPEG, type) => storage(person, 'POST', `object/member-photos/${name}`, bytes, type);
const sign = (person, name) => storage(person, 'POST', `object/sign/member-photos/${name}`, JSON.stringify({ expiresIn: 60 }), 'application/json');
const remove = (person, names) => storage(person, 'DELETE', 'object/member-photos', JSON.stringify({ prefixes: names }), 'application/json');
const exists = (name) => sql(`select count(*) from storage.objects where bucket_id = 'member-photos' and name = '${name}'`) === '1';
const nameFor = (person, organization = orgId) => `${organization}/${person.memberId}/${randomUUID()}.jpg`;
/** Envia a foto e a marca como a atual. */
const photo = async (person) => {
  const name = nameFor(person);
  ok(await upload(person, name));
  ok(await person.insert('member_photos', { ...org, member_id: person.memberId, path: name }));
  return name;
};

test('avisos: só a liderança publica e apaga; o autor vem do login', async () => {
  denied(await musico.insert('notices', { ...org, body: 'Sou músico' }));
  denied(await fora.who.admin.insert('notices', { ...org, body: 'De fora' }));
  denied(await lider.insert('notices', { ...org, body: 'x', author_member_id: admin.memberId }));
  const notice = ok(await lider.insert('notices', { ...org, body: '  Ensaio às 18h  ' }))[0];
  assert.equal(notice.author_member_id, lider.memberId);
  assert.equal(notice.body, 'Ensaio às 18h');
  fails(await lider.insert('notices', { ...org, body: '   ' }), /notices_body_check/);
  fails(await lider.insert('notices', { ...org, body: 'a'.repeat(501) }), /notices_body_check/);
  assert.equal(ok(await musico.select('notices', `&organization_id=eq.${orgId}`)).length, 1);
  nothing(await fora.who.admin.select('notices', `&organization_id=eq.${orgId}`));
  nothing(await musico.remove('notices', `id=eq.${notice.id}`));
  denied(await lider.update('notices', `id=eq.${notice.id}`, { body: 'outro' }));
  assert.equal(ok(await admin.remove('notices', `id=eq.${notice.id}`)).length, 1);
  denied(await client(null).select('notices'));
});

test('aniversário: cada um informa o seu, o administrador só apaga', async () => {
  const row = { ...org, member_id: musico.memberId, month: 2, day: 29 };
  denied(await admin.insert('member_birthdays', row));
  denied(await musico2.insert('member_birthdays', row));
  ok(await musico.insert('member_birthdays', row));
  fails(await musico.update('member_birthdays', `member_id=eq.${musico.memberId}`, { day: 30 }), /member_birthdays/);
  ok(await musico.update('member_birthdays', `member_id=eq.${musico.memberId}`, { month: 3, day: 31 }));
  nothing(await admin.update('member_birthdays', `member_id=eq.${musico.memberId}`, { day: 1 }));
  nothing(await lider.remove('member_birthdays', `member_id=eq.${musico.memberId}`));
  assert.equal(ok(await musico3.select('member_birthdays', `&organization_id=eq.${orgId}`)).length, 1);
  nothing(await fora.who.admin.select('member_birthdays', `&organization_id=eq.${orgId}`));
  assert.equal(ok(await admin.remove('member_birthdays', `member_id=eq.${musico.memberId}`)).length, 1);
});

test('foto: envio só no próprio cadastro, com limite de tamanho e tipo; bucket privado', async () => {
  denied(await client(null).select('member_photos'));
  assert.ok((await upload(musico2, nameFor(musico))).status >= 400, 'no cadastro de outro');
  assert.ok((await upload(admin, nameFor(musico))).status >= 400, 'administrador não envia pelos outros');
  assert.ok((await upload(musico, `${orgId}/${musico.memberId}/foto.jpg`)).status >= 400, 'nome fora do formato');
  assert.ok((await upload(musico, nameFor(musico), Buffer.alloc(320 * 1024))).status >= 400, 'grande demais');
  assert.ok((await upload(musico, nameFor(musico), JPEG, 'image/png')).status >= 400, 'tipo errado');
  denied(await musico2.insert('member_photos', { ...org, member_id: musico.memberId, path: nameFor(musico) }));
  fails(await musico.insert('member_photos', { ...org, member_id: musico.memberId, path: nameFor(musico2) }), /member_photos_check/);

  const name = await photo(musico);
  const signed = ok(await sign(musico2, name));
  const image = await fetch(`${url}/storage/v1${signed.signedURL}`);
  assert.equal(image.status, 200);
  assert.ok((await sign(fora.who.admin, name)).status >= 400, 'outra igreja');
  assert.ok((await sign(null, name)).status >= 400, 'sem login');
  assert.notEqual((await fetch(`${url}/storage/v1/object/public/member-photos/${name}`)).status, 200);
  for (const person of [musico2, lider, fora.who.admin]) await remove(person, [name]);
  assert.ok(exists(name), 'colega, líder e outra igreja não apagam a foto em uso');
  nothing(await lider.remove('member_photos', `member_id=eq.${musico.memberId}`));
  assert.equal(ok(await admin.remove('member_photos', `member_id=eq.${musico.memberId}`)).length, 1);
  ok(await remove(admin, [name]));
  assert.ok(!exists(name));
});

test('foto: no máximo 5 arquivos por cadastro', async () => {
  const sent = [];
  for (let i = 0; i < 5; i += 1) {
    sent.push(nameFor(admin));
    ok(await upload(admin, sent[i]));
  }
  assert.ok((await upload(admin, nameFor(admin))).status >= 400);
  ok(await remove(admin, sent));
});

test('sair da equipe: a pessoa ainda apaga o próprio arquivo, e os avisos ficam', async () => {
  const name = await photo(musico3);
  ok(await musico3.insert('member_birthdays', { ...org, member_id: musico3.memberId, month: 5, day: 1 }));
  ok(await musico3.rpc('leave_organization', { p_organization_id: orgId }));
  assert.equal(sql(`select count(*) from public.member_birthdays where member_id = '${musico3.memberId}'`), '0');
  assert.equal(sql(`select count(*) from public.member_photos where member_id = '${musico3.memberId}'`), '0');
  assert.ok((await sign(musico2, name)).status >= 400, 'sobra não aparece para a equipe');
  ok(await remove(musico3, [name]));
  assert.ok(!exists(name));
});

test('removido pela liderança: quem removeu apaga o arquivo; sobras antigas aparecem para limpeza', async () => {
  ok(await musico3.rpc('join_organization', { p_code: code }));
  musico3.memberId = ok(await musico3.select('members', `&user_id=eq.${musico3.userId}&organization_id=eq.${orgId}`))[0].id;
  const name = await photo(musico3);
  ok(await lider.remove('members', `id=eq.${musico3.memberId}`));
  assert.ok(!ok(await lider.rpc('photo_leftovers')).includes(name), 'recente: pode ser envio em andamento');
  sql(`update storage.objects set created_at = now() - interval '1 hour' where name = '${name}'`);
  assert.ok(ok(await lider.rpc('photo_leftovers')).includes(name));
  assert.ok(!ok(await musico2.rpc('photo_leftovers')).includes(name));
  assert.ok(!ok(await fora.who.admin.rpc('photo_leftovers')).includes(name));
  await remove(fora.who.admin, [name]);
  await remove(musico2, [name]);
  assert.ok(exists(name));
  ok(await remove(lider, [name]));
  assert.ok(!exists(name));
});

test('excluir a conta apaga aniversário, foto e avisos, com e sem histórico', async () => {
  for (const history of [true, false]) {
    const person = await signUp(`extras-exclui-${history}`);
    const password = `Outra-${randomUUID()}`;
    ok(await storage(person, 'GET', 'bucket')); // sessão válida
    const put = await fetch(`${url}/auth/v1/user`, { method: 'PUT', headers: { apikey: key, Authorization: `Bearer ${person.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) });
    assert.equal(put.status, 200);
    ok(await person.rpc('join_organization', { p_code: code }));
    person.memberId = ok(await person.select('members', `&user_id=eq.${person.userId}`))[0].id;
    ok(await admin.rpc('set_member_role', { p_member_id: person.memberId, p_role: 'TEAM_LEADER' }));
    if (history) await event({ date: '2026-01-04', status: 'PUBLISHED' }, [[person, 'Baixo']]);
    const name = await photo(person);
    ok(await person.insert('member_birthdays', { ...org, member_id: person.memberId, month: 7, day: 9 }));
    const notice = ok(await person.insert('notices', { ...org, body: 'Meu aviso' }))[0];
    const login = await fetch(`${url}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: key, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: person.email, password }) });
    const fresh = { ...client((await login.json()).access_token), memberId: person.memberId };
    ok(await fresh.rpc('delete_my_account', { p_confirm_email: person.email }));
    nothing(await admin.select('member_birthdays', `&member_id=eq.${person.memberId}`));
    nothing(await admin.select('member_photos', `&member_id=eq.${person.memberId}`));
    nothing(await admin.select('notices', `&id=eq.${notice.id}`));
    assert.equal(ok(await admin.select('members', `&id=eq.${person.memberId}`)).length, history ? 1 : 0);
    // O aparelho apaga o arquivo logo depois, com a sessão que ainda tem.
    ok(await remove(fresh, [name]));
    assert.ok(!exists(name), 'arquivo apagado depois da conta');
  }
});

const list = async (person, prefix) =>
  (await storage(person, 'POST', 'object/list/member-photos', JSON.stringify({ prefix, limit: 100 }), 'application/json')).body.map((item) => item.name);

test('apagar a igreja: os arquivos só ficam livres depois, e para quem a apagou', async () => {
  const other = await buildChurch('extras-apagar');
  const { admin: boss, lider: second, musico: member, musico2: left } = other.who;
  const names = [];
  for (const person of [member, left]) {
    const name = nameFor(person, other.id);
    ok(await upload(person, name));
    names.push(name);
  }
  ok(await member.insert('member_photos', { organization_id: other.id, member_id: member.memberId, path: names[0] }));
  ok(await left.rpc('leave_organization', { p_organization_id: other.id }));
  ok(await boss.insert('notices', { organization_id: other.id, body: 'Fim' }));
  const title = ok(await boss.select('organizations', `&id=eq.${other.id}`))[0].name;
  fails(await boss.rpc('delete_organization', { p_organization_id: other.id, p_confirm_name: 'errado' }), /name_mismatch/);
  assert.ok(names.every(exists));
  ok(await boss.rpc('delete_organization', { p_organization_id: other.id, p_confirm_name: title }));
  assert.equal(sql(`select count(*) from public.notices where organization_id = '${other.id}'`), '0');
  for (const person of [second, fora.who.admin]) {
    assert.deepEqual(await list(person, other.id), []);
    assert.ok(!ok(await person.rpc('photo_leftovers')).some((n) => names.includes(n)));
    await remove(person, names);
  }
  assert.ok(names.every(exists), 'outros não apagam');
  assert.equal((await list(boss, other.id)).length, 2, 'uma pasta por pessoa, inclusive de quem saiu');
  assert.equal(ok(await boss.rpc('photo_leftovers')).filter((n) => names.includes(n)).length, 2);
  ok(await remove(boss, names));
  assert.ok(!names.some(exists));
});

const signedUpload = async (person, name) => {
  const res = await storage(person, 'POST', `object/upload/sign/member-photos/${name}`, '{}', 'application/json');
  assert.ok(res.status < 300, JSON.stringify(res.body));
  return () => storage(null, 'PUT', res.body.url.slice(1), JPEG);
};

test('link de envio assinado não fura o limite de 5, nem em paralelo, nem depois de removido', async () => {
  const church = await buildChurch('extras-assinado');
  const { admin: boss, musico: member, musico2: removed } = church.who;
  const uploads = [];
  for (let i = 0; i < 9; i += 1) uploads.push(await signedUpload(member, nameFor(member, church.id)));
  const results = await Promise.all(uploads.map((send) => send()));
  assert.equal(results.filter((r) => r.status < 300).length, 5, JSON.stringify(results.map((r) => r.status)));
  assert.equal(sql(`select count(*) from storage.objects where bucket_id = 'member-photos' and name like '${church.id}/${member.memberId}/%'`), '5');

  const name = nameFor(removed, church.id);
  const later = await signedUpload(removed, name);
  ok(await boss.remove('members', `id=eq.${removed.memberId}`));
  assert.ok((await later()).status >= 400, 'envio depois da remoção');
  assert.ok(!exists(name));
});

test('pode rodar de novo sem perder nada', async () => {
  ok(await admin.insert('notices', { ...org, body: 'Fica' }));
  const count = () => sql('select (select count(*) from public.notices) + (select count(*) from public.member_photos) + (select count(*) from storage.objects)');
  const before = count();
  const file = readFileSync(new URL('../migrations/20261228001300_avisos_aniversarios_fotos.sql', import.meta.url));
  execFileSync('docker', ['exec', '-i', 'supabase_db_4worship', 'psql', '-U', 'postgres', '-d', 'postgres', '-q', '-v', 'ON_ERROR_STOP=1'], { input: file, stdio: ['pipe', 'ignore', 'pipe'] });
  assert.equal(count(), before);
});
