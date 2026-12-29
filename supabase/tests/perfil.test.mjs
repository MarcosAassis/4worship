// Foto e aniversário em todos os grupos (migração 001500). Só o Supabase local.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { buildChurch, denied, nothing, ok, sql } from './apoio.mjs';

const { id: orgId, who } = await buildChurch('perfil');
const { admin, lider, musico, musico2 } = who;
const org = { organization_id: orgId };
const removals = (memberId) =>
  sql(`select coalesce(string_agg(kind, ',' order by kind), '') from public.member_extra_removals where member_id = '${memberId}'`);
const give = async (person) => {
  ok(await person.insert('member_birthdays', { ...org, member_id: person.memberId, month: 3, day: 9 }));
  ok(await person.insert('member_photos', { ...org, member_id: person.memberId, path: `${orgId}/${person.memberId}/${randomUUID()}.jpg` }));
};

test('só a remoção por outra pessoa fica anotada, e só a própria pessoa vê e apaga a anotação', async () => {
  await give(musico);
  const own = `member_id=eq.${musico.memberId}`;
  ok(await musico.remove('member_photos', own));
  assert.equal(removals(musico.memberId), '');
  await musico.insert('member_photos', { ...org, member_id: musico.memberId, path: `${orgId}/${musico.memberId}/${randomUUID()}.jpg` });
  ok(await admin.remove('member_photos', own));
  ok(await admin.remove('member_birthdays', own));
  assert.equal(removals(musico.memberId), 'birthday,photo');
  for (const person of [admin, lider, musico2]) {
    nothing(await person.select('member_extra_removals', `&${own}`));
    nothing(await person.remove('member_extra_removals', own));
  }
  denied(await musico.insert('member_extra_removals', { ...org, member_id: musico.memberId, kind: 'photo' }));
  assert.equal(ok(await musico.select('member_extra_removals', `&${own}`)).length, 2);
  assert.equal(ok(await musico.remove('member_extra_removals', own)).length, 2);
});

test('sair, ser removido e apagar a igreja não deixam anotação', async () => {
  await give(musico2);
  ok(await lider.remove('members', `id=eq.${musico2.memberId}`));
  assert.equal(removals(musico2.memberId), '');
  await give(lider);
  ok(await lider.rpc('leave_organization', { p_organization_id: orgId }));
  assert.equal(removals(lider.memberId), '');
  await give(who.musico3);
  ok(await admin.remove('member_photos', `member_id=eq.${who.musico3.memberId}`));
  await give(admin);
  const name = ok(await admin.select('organizations', `&id=eq.${orgId}`))[0].name;
  ok(await admin.rpc('delete_organization', { p_organization_id: orgId, p_confirm_name: name }));
  assert.equal(sql(`select count(*) from public.member_extra_removals where organization_id = '${orgId}'`), '0');
});

test('pode rodar de novo', () => {
  const file = readFileSync(new URL('../migrations/20261228001500_foto_e_aniversario_em_todos.sql', import.meta.url));
  execFileSync('docker', ['exec', '-i', 'supabase_db_4worship', 'psql', '-U', 'postgres', '-d', 'postgres', '-q', '-v', 'ON_ERROR_STOP=1'], { input: file, stdio: ['pipe', 'ignore', 'pipe'] });
  assert.equal(sql("select count(*) from pg_policies where tablename = 'member_extra_removals'"), '2');
});
