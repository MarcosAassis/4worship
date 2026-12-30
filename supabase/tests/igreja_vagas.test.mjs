// Vagas da igreja, entrada com aprovação e prazo de 30 dias (migração 002300). Só o Supabase local.
// Uso: node --test supabase/tests/igreja_vagas.test.mjs
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { client, denied, fails, ok, run, signUp, sql } from './apoio.mjs';

const psql = (input) => execFileSync('docker', ['exec', '-i', 'supabase_db_4worship', 'psql', '-U', 'postgres', '-d', 'postgres', '-tAq', '-v', 'ON_ERROR_STOP=1'],
  { input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
const file = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const migrate = () => psql(file('../migrations/20261228002300_igreja_vagas.sql'));
migrate();

const enforce = (on) => sql(`select private.set_billing_enforcement(${on})`);
after(() => sql('update private.billing_settings set enforce = false, enforced_since = null'));

let n = 0;
/** Ministério novo, com o próprio administrador (1 pessoa). */
async function ministry(label, person) {
  const admin = person ?? await signUp(`adm-${label}-${++n}`);
  const id = ok(await admin.rpc('create_organization', { p_name: `${label} ${run}-${n}` }));
  const invite = ok(await admin.select('organization_invites', `&organization_id=eq.${id}`))[0].code;
  return { id, admin, invite };
}
/** Igreja com ADMIN, MEMBER e VIEWER, sem ministério. */
async function newChurch(label) {
  const [boss, helper, viewer] = await Promise.all(['chefe', 'ajuda', 'olha'].map((r) => signUp(`${r}-${label}`)));
  const id = ok(await boss.rpc('create_church', { p_name: `Igreja ${label} ${run}`, p_organization_id: null }));
  for (const [person, p_role] of [[helper, 'MEMBER'], [viewer, 'VIEWER']]) {
    const token = ok(await boss.rpc('create_church_admin_invite', { p_church_id: id, p_role }));
    ok(await person.rpc('accept_church_admin_invite', { p_code: token }));
  }
  const church = { id, boss, helper, viewer };
  church.view = async (who = boss) => ok(await who.rpc('my_churches')).find((c) => c.id === id);
  church.code = (await church.view()).code;
  return church;
}
const ask = async (m, church) => ok(await m.admin.rpc('join_church', { p_organization_id: m.id, p_code: church.code }));
const approve = (who, church, m) => who.rpc('approve_church_request', { p_church_id: church.id, p_organization_id: m.id });
const reject = (who, church, m) => who.rpc('reject_church_request', { p_church_id: church.id, p_organization_id: m.id });
const link = async (church, ...ministries) => {
  for (const m of ministries) {
    await ask(m, church);
    ok(await approve(church.boss, church, m));
  }
};
const seats = (who, m, p_seats) => who.rpc('set_ministry_seats', { p_organization_id: m.id, p_seats });
const pending = async (m) => ok(await m.admin.rpc('organization_church_request', { p_organization_id: m.id }));
const requests = async (church) => ok(await church.boss.rpc('church_requests', { p_church_id: church.id }));
const churchId = (m) => sql(`select church_id from public.organizations where id = '${m.id}'`);
const add = (m) => m.admin.insert('members', { organization_id: m.id, name: `Pessoa ${Math.random()}` });
const people = (m) => Number(sql(`select count(*) from public.members where organization_id = '${m.id}' and removed_at is null`));
const fill = (m, total) => sql(`insert into public.members (organization_id, name)
  select '${m.id}', 'P' || n || random() from generate_series(1, ${total - people(m)}) n`);
const status = async (m) => ok(await m.admin.rpc('billing_status', { p_organization_id: m.id }));
const full = async (m) => fails(await add(m), /plan_limit_reached/);
const usage = async (church) => {
  const c = await church.view();
  return { used: c.used, reserved: c.reserved, available: c.available, by: Object.fromEntries(c.organizations.map((o) => [o.id, [o.people, o.used, o.seats]])) };
};
const join = async (person, m) => ok(await person.rpc('join_organization', { p_code: m.invite }));
const setPlan = (church, plan) => sql(`select private.set_church_plan('${church.id}', '${plan}')`);
const exempt = (church, on) => sql(`select private.set_church_exemption('${church.id}', ${on})`);
const ownPlan = (m, plan) => sql(`insert into private.billing_accounts (organization_id, subscription_id, status, plan)
  values ('${m.id}', 'sub_${m.id}', 'active', '${plan}') on conflict (organization_id) do update set plan = excluded.plan`);
const grace = (m) => sql(`select round(extract(epoch from until - now()) / 86400) from private.church_grace where organization_id = '${m.id}'`);

test('só o dono do projeto muda plano e isenção; nada novo aberto na API', async () => {
  const church = await newChurch('fechado');
  const m = await ministry('Fechado');
  for (const person of [church.boss, m.admin, client(null)]) {
    for (const [name, args] of [['set_church_plan', { p_church_id: church.id, p_plan: 'unlimited' }],
      ['set_church_exemption', { p_church_id: church.id, p_exempt: true }]]) {
      assert.ok((await person.rpc(name, args)).status >= 400, name);
    }
    for (const table of ['church_plans', 'church_requests', 'church_grace']) assert.ok((await person.select(table)).status >= 400);
  }
  denied(await m.admin.update('organizations', `id=eq.${m.id}`, { church_seats: 5 }));
  for (const [name, args] of [
    ['organization_church_request', { p_organization_id: m.id }], ['cancel_church_request', { p_organization_id: m.id }],
    ['church_requests', { p_church_id: church.id }], ['approve_church_request', { p_church_id: church.id, p_organization_id: m.id }],
    ['reject_church_request', { p_church_id: church.id, p_organization_id: m.id }],
    ['set_ministry_seats', { p_organization_id: m.id, p_seats: 1 }], ['my_churches', {}],
  ]) denied(await client(null).rpc(name, args));
  assert.deepEqual([(await church.view()).capacity, (await church.view()).plan, (await church.view()).exempt], [10, 'free', false]);
  assert.throws(() => setPlan(church, 'dourado'));
});

test('entrar pede aprovação: quem aprova, recusa e cancela', async () => {
  const church = await newChurch('pedido');
  const other = await newChurch('pedido-outra');
  const m = await ministry('Pedido');
  assert.equal(await ask(m, church), church.id);
  assert.equal(churchId(m), '');
  assert.deepEqual([(await pending(m)).church_id, (await pending(m)).name], [church.id, `Igreja pedido ${run}`]);
  const [req] = await requests(church);
  assert.deepEqual([req.organization_id, req.people, req.new_seats, req.requested_by], [m.id, 1, 1, `Teste adm-Pedido-${n}`]);
  assert.deepEqual((await church.view()).organizations, []);

  const stranger = await signUp('de-fora-vagas');
  await join(stranger, m);
  for (const person of [church.helper, church.viewer, m.admin, stranger, other.boss]) {
    fails(await approve(person, church, m), /not_allowed/);
    fails(await reject(person, church, m), /not_allowed/);
    fails(await person.rpc('church_requests', { p_church_id: church.id }), /not_allowed/);
  }
  for (const person of [church.boss, stranger]) {
    assert.equal(ok(await person.rpc('organization_church_request', { p_organization_id: m.id })), null);
    fails(await person.rpc('cancel_church_request', { p_organization_id: m.id }), /not_allowed/);
  }
  fails(await approve(other.boss, other, m), /request_not_found/);

  // Um pedido por ministério: o novo substitui. Gerar código não apaga o pedido.
  await ask(m, other);
  assert.deepEqual(await requests(church), []);
  ok(await other.boss.rpc('reset_church_code', { p_church_id: other.id }));
  assert.equal((await requests(other)).length, 1);
  ok(await reject(other.boss, other, m));
  assert.equal(await pending(m), null);
  fails(await approve(other.boss, other, m), /request_not_found/);
  fails(await reject(other.boss, other, m), /request_not_found/);

  await ask(m, church);
  ok(await m.admin.rpc('cancel_church_request', { p_organization_id: m.id }));
  fails(await approve(church.boss, church, m), /request_not_found/);
  assert.equal(ok(await m.admin.rpc('join_church', { p_organization_id: m.id, p_code: 'ERRADO' })), null);
  assert.equal(await pending(m), null);

  // Pedido de quem deixou de administrar o ministério não vale.
  await ask(m, church);
  sql(`update public.members set role = 'ADMIN' where organization_id = '${m.id}' and user_id = '${stranger.userId}'`);
  sql(`update public.members set role = 'MUSICIAN' where organization_id = '${m.id}' and user_id = '${m.admin.userId}'`);
  assert.deepEqual(await requests(church), []);
  fails(await approve(church.boss, church, m), /request_not_found/);

  // ADMIN da igreja que também administra o ministério entra direto; create_church também.
  const mine = await ministry('Do chefe', church.boss);
  assert.equal(await ask(mine, church), church.id);
  assert.equal(churchId(mine), church.id);
  // MEMBER não: fica pendente.
  const theirs = await ministry('Da ajuda', church.helper);
  await ask(theirs, church);
  assert.equal(churchId(theirs), '');
});

test('vagas fixas: ADMIN e MEMBER definem; a soma não passa da capacidade', async () => {
  const church = await newChurch('fixas');
  const [a, b] = [await ministry('FixaA'), await ministry('FixaB')];
  await link(church, a, b);
  fill(a, 3);
  for (const person of [church.viewer, a.admin, b.admin]) fails(await seats(person, a, 5), /not_allowed/);
  fails(await seats(church.boss, a, -1), /invalid_seats/);
  fails(await seats(church.boss, a, 2), /seats_below_people/);
  fails(await seats(church.boss, a, 11), /seats_exceed_capacity/);
  ok(await seats(church.boss, a, 6));
  fails(await seats(church.helper, b, 5), /seats_exceed_capacity/);
  ok(await seats(church.helper, b, 4));
  assert.deepEqual(await usage(church), { used: 4, reserved: 10, available: 0, by: { [a.id]: [3, 3, 6], [b.id]: [1, 1, 4] } });
  ok(await seats(church.helper, b, null));
  assert.equal((await usage(church)).available, 3);

  // Sair, ou ser desligado, tira o número e não dá prazo.
  setPlan(church, 'up_to_25');
  ok(await church.boss.rpc('leave_church', { p_organization_id: a.id }));
  assert.equal(sql(`select church_seats from public.organizations where id = '${a.id}'`), '');
  assert.equal(grace(a), '');
  fails(await seats(church.boss, a, 5), /not_allowed/);
});

test('cobrança desligada: nada é barrado', async () => {
  const church = await newChurch('desligada');
  const a = await ministry('Livre');
  await link(church, a);
  ok(await seats(church.boss, a, 1));
  ok(await add(a));
  const s = await status(a);
  assert.deepEqual([s.enforced, s.limit, s.limit_source], [false, null, 'church']);
  assert.equal((await church.view()).enforced, false);
});

test('ligada: vagas livres divididas, número fixo reservado e última vaga disputada', async () => {
  const church = await newChurch('dividida');
  const [a, b, c] = [await ministry('DivA'), await ministry('DivB'), await ministry('DivC')];
  await link(church, a, b, c);
  ok(await seats(church.boss, c, 3));
  enforce(true);
  try {
    // 10 - 3 fixas = 7 para A e B; cada um já tem 1.
    fill(a, 4);
    fill(b, 2);
    const last = await Promise.all([add(a), add(b), add(a), add(b)]);
    assert.equal(last.filter((r) => r.status < 300).length, 1);
    await full(a);
    await full(b);
    // O fixo usa a reserva dele, e não passa dela.
    ok(await add(c));
    ok(await add(c));
    await full(c);
    assert.deepEqual([(await usage(church)).used, (await usage(church)).available], [10, 0]);

    const refused = await add(a);
    assert.deepEqual(JSON.parse(refused.body.details), { limit: people(a), people: people(a), church: true });
    const s = await status(a);
    assert.deepEqual([s.limit, s.people, s.limit_source, s.church.seats, s.church.capacity, s.church.used, s.plan],
      [people(a), people(a), 'church', null, 10, people(a), 'free']);
    const late = await signUp('tarde-vagas');
    fails(await late.rpc('join_organization', { p_code: a.invite }), /plan_limit_reached/);

    // Aprovar um ministério com a igreja cheia pode: ninguém é removido, só não entra gente nova.
    const d = await ministry('DivD');
    fill(d, 5);
    await link(church, d);
    assert.equal(people(d), 5);
    await full(d);
    // Nem quem tem número fixo faz o total crescer depois que a capacidade foi passada.
    ok(await c.admin.remove('members', `organization_id=eq.${c.id}&user_id=is.null`));
    await full(c);

    // Plano maior abre vagas; sem limite e isenção também.
    setPlan(church, 'up_to_25');
    assert.equal((await church.view()).capacity, 25);
    ok(await add(a));
    setPlan(church, 'unlimited');
    fill(b, 40);
    assert.equal((await status(b)).limit, null);
    await full((ok(await seats(church.boss, c, people(c))), c));
    setPlan(church, 'free');
    await full(a);
    exempt(church, true);
    assert.deepEqual([(await church.view()).capacity, (await church.view()).available, (await church.view()).exempt], [null, null, true]);
    ok(await add(a));
    exempt(church, false);
    await full(a);

    // Ministério independente continua como era.
    const alone = await ministry('Sozinho');
    fill(alone, 10);
    await full(alone);
    const s2 = await status(alone);
    assert.deepEqual([s2.limit, s2.church, s2.limit_source], [10, null, 'own']);
  } finally {
    enforce(false);
  }
});

test('a mesma conta em dois ministérios da igreja usa uma vaga', async () => {
  const church = await newChurch('repetida');
  const [a, b] = [await ministry('RepA'), await ministry('RepB')];
  await link(church, a, b);
  const twice = await signUp('em-dois');
  const later = await signUp('depois');
  await join(twice, a);
  await join(later, a);
  fill(a, 7);
  fill(b, 3);
  ok(await seats(church.boss, b, 3));
  enforce(true);
  try {
    assert.equal((await usage(church)).used, 10);
    await full(a);
    await full(b);
    // Quem já está na igreja entra no outro ministério, mesmo cheio, sem ocupar vaga.
    await join(twice, b);
    assert.deepEqual(await usage(church), { used: 10, reserved: 3, available: 0, by: { [a.id]: [7, 7, null], [b.id]: [4, 3, 3] } });
    await full(b);
    const s = await status(b);
    assert.deepEqual([s.people, s.limit, s.church.used, s.church.seats], [4, 4, 3, 3]);
    assert.equal((await church.view()).total_people, 10);
    // Fixar compara com as vagas usadas, não com o total de pessoas.
    fails(await seats(church.boss, b, 2), /seats_below_people/);
    ok(await seats(church.boss, b, 3));

    // Saiu do ministério de origem: a vaga passa para o outro, que fica acima do número.
    ok(await twice.rpc('leave_organization', { p_organization_id: a.id }));
    assert.deepEqual((await usage(church)).by, { [a.id]: [6, 6, null], [b.id]: [4, 4, 3] });
    assert.equal(people(b), 4);
    await full(b);

    // Um pedido diz quantas vagas novas vai usar.
    const c = await ministry('RepC', later);
    fill(c, 3);
    await ask(c, church);
    assert.deepEqual((await requests(church)).map((r) => [r.people, r.new_seats]), [[3, 2]]);
  } finally {
    enforce(false);
  }
});

test('plano ou isenção do próprio ministério: nunca fica com menos', async () => {
  const church = await newChurch('propria');
  const [a, b] = [await ministry('PropA'), await ministry('PropB')];
  await link(church, a, b);
  ownPlan(a, 'up_to_25');
  ok(await seats(church.boss, a, 2));
  enforce(true);
  try {
    fill(a, 25);
    await full(a);
    assert.deepEqual([(await status(a)).limit, (await status(a)).limit_source], [25, 'own']);
    ownPlan(a, 'unlimited');
    ok(await add(a));
    sql(`delete from private.billing_accounts where organization_id = '${a.id}'`);
    await full(a);
    sql(`select private.grant_billing_exemption('${a.id}', 12)`);
    ok(await add(a));
    assert.equal((await status(a)).limit, null);
    // O plano de um não vale para o outro: as vagas da igreja já foram usadas, e B não cresce.
    await full(b);
  } finally {
    enforce(false);
  }
});

test('plano diminuído: as fixas acima da capacidade não passam do total', async () => {
  const church = await newChurch('menor');
  const [a, b] = [await ministry('MenorA'), await ministry('MenorB')];
  await link(church, a, b);
  setPlan(church, 'up_to_25');
  ok(await seats(church.boss, a, 12));
  ok(await seats(church.boss, b, 12));
  fill(a, 6);
  setPlan(church, 'free');
  enforce(true);
  try {
    fill(b, 4);
    await full(b);
    await full(a);
    // Diminuir pode, mesmo com a soma ainda acima; aumentar não.
    ok(await seats(church.boss, a, 8));
    fails(await seats(church.boss, a, 9), /seats_exceed_capacity/);
  } finally {
    enforce(false);
  }
});

test('número fixo não soma por cima do que os sem número já usam', async () => {
  const church = await newChurch('furo');
  const [a, b] = [await ministry('FuroA'), await ministry('FuroB')];
  await link(church, a, b);
  const total = () => people(a) + people(b);
  enforce(true);
  try {
    fill(a, 9);
    for (const n_ of [10, 2]) fails(await seats(church.boss, b, n_), /seats_exceed_capacity/);
    for (const n_ of [100001, 2147483647]) fails(await seats(church.boss, b, n_), /invalid_seats/);
    ok(await seats(church.boss, b, 1));
    await full(b);
    await full(a);
    // Fixar, encher e tirar o número, em sequência, não passa de 10.
    ok(await seats(church.boss, b, null));
    await full(b);
    ok(await a.admin.remove('members', `organization_id=eq.${a.id}&user_id=is.null`));
    ok(await seats(church.boss, b, 9));
    fill(b, 9);
    await full(b);
    await full(a);
    ok(await seats(church.boss, b, null));
    fails(await seats(church.boss, a, 2), /seats_exceed_capacity/);
    await full(a);
    await full(b);
    assert.equal(total(), 10);
    assert.equal((await church.view()).available, 0);
    // Um ministério grande aprovado depois também não deixa o fixo crescer.
    ok(await b.admin.remove('members', `organization_id=eq.${b.id}&user_id=is.null`));
    ok(await seats(church.boss, a, 5));
    const big = await ministry('FuroGrande');
    fill(big, 9);
    await link(church, big);
    await full(a);
    await full(b);
    assert.equal((await church.view()).available, 0);
  } finally {
    enforce(false);
  }
});

test('aprovar e cancelar ao mesmo tempo: só um dos dois vale', async () => {
  const church = await newChurch('corrida');
  for (let i = 0; i < 6; i++) {
    const m = await ministry('Corrida');
    await ask(m, church);
    const [approved, cancelled] = await Promise.all([approve(church.boss, church, m),
      m.admin.rpc('cancel_church_request', { p_organization_id: m.id })]);
    ok(cancelled);
    if (approved.status < 300) assert.equal(churchId(m), church.id);
    else {
      fails(approved, /request_not_found/);
      assert.equal(churchId(m), '');
    }
    assert.equal(await pending(m), null);
  }
});

test('30 dias: só quando uma igreja paga ou isenta é desfeita', async () => {
  const free = await newChurch('gratis');
  const paid = await newChurch('paga');
  const gift = await newChurch('isenta');
  const [a, b, c] = [await ministry('PrazoA'), await ministry('PrazoB'), await ministry('PrazoC')];
  await link(free, a);
  await link(paid, b);
  await link(gift, c);
  setPlan(paid, 'up_to_25');
  exempt(gift, true);
  for (const m of [a, b, c]) fill(m, 12);
  const songs = () => sql(`select count(*) from public.members where organization_id in ('${a.id}', '${b.id}', '${c.id}')`);

  ok(await free.boss.rpc('delete_church', { p_church_id: free.id }));
  ok(await paid.boss.rpc('delete_church', { p_church_id: paid.id }));
  // Último ADMIN excluído também.
  ok(await gift.boss.rpc('delete_my_account', { p_confirm_email: gift.boss.email }));
  assert.deepEqual([grace(a), grace(b), grace(c)], ['', '30', '30']);
  assert.equal(songs(), '36');
  enforce(true);
  try {
    await full(a);
    ok(await add(b));
    ok(await add(c));
    const s = await status(b);
    assert.deepEqual([s.limit, s.limit_source, s.church, typeof s.grace_until], [null, 'grace', null, 'string']);
    // Entrar em outra igreja encerra o prazo, e sair dela não o traz de volta.
    const next = await newChurch('seguinte');
    await link(next, c);
    assert.equal(grace(c), '');
    ok(await c.admin.rpc('leave_church', { p_organization_id: c.id }));
    await full(c);
    // Vencido o prazo, vale o plano do ministério.
    sql(`update private.church_grace set until = now() - interval '1 second' where organization_id = '${b.id}'`);
    await full(b);
    const after_ = await status(b);
    assert.deepEqual([after_.limit, after_.limit_source, after_.grace_until], [10, 'own', null]);
  } finally {
    enforce(false);
  }
});

test('rodar o arquivo de novo não muda nada, e o conferir dá tudo true', async () => {
  const snapshot = () => sql(`select (select count(*) from private.church_plans) || '/' || (select count(*) from private.church_requests)
    || '/' || (select count(*) from private.church_grace) || '/' || (select coalesce(sum(church_seats), 0) from public.organizations)`);
  const before = snapshot();
  migrate();
  assert.equal(snapshot(), before);
  const rows = psql(file('../conferir.sql')).trim().split('\n');
  assert.equal(rows.length, 35);
  assert.deepEqual(rows.filter((r) => /^(17|34|35)\./.test(r) && !r.endsWith('|t')), []);
});
