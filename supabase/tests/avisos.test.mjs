// Avisos de ensaio, recados e lembretes (001700). Uso: node --test supabase/tests/avisos.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { buildChurch, client, denied, ok, run, sql } from './apoio.mjs';

const SECRET = 'segredo-somente-de-teste-local-0123456789';
sql(`select private.set_push_secret('${SECRET}')`);

/** Um fuso em que agora são `hour` horas, e a data de lá com deslocamento em dias. */
function zoneAt(hour) {
  let offset = hour - new Date().getUTCHours();
  if (offset > 14) offset -= 24;
  if (offset < -12) offset += 24;
  const zone = offset >= 0 ? `Etc/GMT-${offset}` : `Etc/GMT+${-offset}`;
  const day = (n) => new Date(Date.now() + offset * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);
  return { zone, day };
}

const endpoint = (label) => `https://fcm.googleapis.com/fcm/send/${label}-${run}`;
const subscribe = async (person, label) =>
  ok(await person.rpc('save_push_subscription', {
    p_endpoint: endpoint(label), p_p256dh: 'B'.repeat(87), p_auth: 'a'.repeat(22),
  }));
const names = (message) => message.targets.map((t) => t.endpoint.split('/').pop().replace(`-${run}`, '')).sort();

async function church(label) {
  const c = await buildChurch(label);
  for (const [name, person] of Object.entries(c.who)) await subscribe(person, `${label}-${name}`);
  return c;
}

async function sweep() {
  const ticket = randomBytes(32).toString('hex');
  sql(`insert into private.push_tickets values (private.token_hash('${ticket}'), now() + interval '5 minutes')`);
  return { ticket, messages: ok(await client(null).rpc('push_sweep', { p_secret: SECRET, p_ticket: ticket })) };
}

test('ensaio marcado, alterado e cancelado: um aviso por mudança, sem o autor nem outro grupo', async () => {
  const A = await church('ens-a');
  const B = await church('ens-b');
  const { admin, lider, musico, musico2 } = A.who;
  const { zone, day } = zoneAt(12);
  ok(await admin.update('organizations', `id=eq.${A.id}`, { time_zone: zone }));
  const lines = [[admin, 'Vocal Líder'], [musico, 'Baixo'], [musico2, 'Bateria']];
  const event = await A.event({ date: day(5), status: 'PUBLISHED' }, lines);
  const push = async (who = admin, id = event.id) => who.rpc('push_rehearsal', { p_secret: SECRET, p_id: id });
  const change = async (fields, who = admin, id = event.id) => ok(await who.update('events', `id=eq.${id}`, fields));

  assert.deepEqual(ok(await push()).targets, []);
  // Dia e depois horário: um aviso só.
  await change({ rehearsal_date: day(3) });
  await change({ rehearsal_time: '20:00', rehearsal_location: 'Sala 2' });
  let message = ok(await push());
  assert.equal(message.title, 'Ensaio marcado');
  assert.match(message.body, /às 20:00, Sala 2/);
  assert.equal(message.event_id, event.id);
  assert.deepEqual(names(message), ['ens-a-musico', 'ens-a-musico2']);
  assert.deepEqual(ok(await push()).targets, []);
  // Ir e voltar não avisa.
  await change({ rehearsal_time: '21:00' });
  await change({ rehearsal_time: '20:00' });
  assert.deepEqual(ok(await push()).targets, []);
  await change({ rehearsal_time: '21:00' }, lider);
  message = ok(await push(lider));
  assert.equal(message.title, 'Ensaio alterado');
  assert.ok(names(message).includes('ens-a-musico') && !names(message).includes('ens-a-lider'));
  await change({ rehearsal_date: null, rehearsal_time: null, rehearsal_location: null });
  assert.equal(ok(await push()).title, 'Ensaio cancelado');

  denied(await push(musico));
  denied(await push(B.who.admin));
  denied(await client(null).rpc('push_rehearsal', { p_secret: SECRET, p_id: event.id }));
  denied(await admin.rpc('push_rehearsal', { p_secret: 'x'.repeat(40), p_id: event.id }));

  // Rascunho e escala passada não avisam.
  const draft = await A.event({ date: day(5) }, lines);
  await change({ rehearsal_date: day(3) }, admin, draft.id);
  denied(await push(admin, draft.id));
  // Publicar com ensaio não é "ensaio marcado": vai no aviso de escala nova.
  await change({ status: 'PUBLISHED' }, admin, draft.id);
  assert.deepEqual(ok(await push(admin, draft.id)).targets, []);
  const started = await A.event({ date: day(0), time: '00:00', status: 'PUBLISHED' }, lines);
  await change({ rehearsal_date: day(0) }, admin, started.id);
  assert.deepEqual(ok(await push(admin, started.id)).targets, []);

  // Quem saiu da equipe não recebe.
  await change({ rehearsal_date: day(2) });
  ok(await musico2.rpc('leave_organization', { p_organization_id: A.id }));
  assert.deepEqual(names(ok(await push())), ['ens-a-musico']);
});

test('recado novo: a equipe do grupo, menos o autor, uma vez', async () => {
  const A = await church('rec-a');
  const B = await church('rec-b');
  const { admin, lider, musico } = A.who;
  const notice = ok(await lider.insert('notices', { organization_id: A.id, body: 'Recado fictício' }))[0];
  const push = (who) => who.rpc('push_notice', { p_secret: SECRET, p_id: notice.id });
  denied(await push(admin)); // não é o autor
  denied(await push(musico));
  denied(await push(B.who.admin));
  const message = ok(await push(lider));
  assert.equal(message.body, 'Recado fictício');
  assert.match(message.title, /^Novo aviso · Igreja rec-a/);
  assert.deepEqual(names(message), ['rec-a-admin', 'rec-a-musico', 'rec-a-musico2', 'rec-a-musico3']);
  assert.deepEqual(ok(await push(lider)).targets, []);
});

test('lembrete na véspera: na hora certa, uma vez, sem quem recusou', async () => {
  const A = await church('lem-a');
  const { admin, musico, musico2, musico3 } = A.who;
  const early = zoneAt(12);
  ok(await admin.update('organizations', `id=eq.${A.id}`, { time_zone: early.zone }));
  const lines = [[musico, 'Baixo'], [musico, 'Vocal Líder'], [musico2, 'Bateria']];
  const event = await A.event(
    { date: early.day(1), status: 'PUBLISHED', rehearsal_date: early.day(0), rehearsal_time: '23:00' },
    lines,
  );
  const draft = await A.event({ date: early.day(1) }, [[musico3, 'Teclado']]);
  const mine = (messages) => messages.filter((m) => [event.id, draft.id].includes(m.event_id));
  assert.deepEqual(mine((await sweep()).messages), [], 'antes das 18h');

  // Agora são 19h no fuso da igreja. A data de amanhã é calculada lá.
  const late = zoneAt(19);
  ok(await admin.update('organizations', `id=eq.${A.id}`, { time_zone: late.zone }));
  sql(`update public.events set date = '${late.day(1)}', rehearsal_date = '${late.day(1)}', rehearsal_time = '18:00'
    where id in ('${event.id}', '${draft.id}')`);
  sql(`update public.event_members set status = 'DECLINED' where event_id = '${event.id}' and member_id = '${musico2.memberId}'`);
  const first = await sweep();
  const [reminder, ...others] = mine(first.messages);
  assert.equal(others.length, 0, 'ensaio no mesmo dia vai junto; rascunho não sai');
  assert.equal(reminder.title, 'Lembrete: é amanhã');
  assert.match(reminder.body, /Ensaio: .* às 18:00/);
  assert.deepEqual(names(reminder), ['lem-a-musico']);
  assert.deepEqual(mine((await sweep()).messages), [], 'não repete');
  denied(await client(null).rpc('push_sweep', { p_secret: SECRET, p_ticket: first.ticket }));
  denied(await client(null).rpc('push_sweep', { p_secret: SECRET, p_ticket: 'f'.repeat(64) }));

  // Ensaio em outro dia tem lembrete próprio na véspera dele.
  const other = await A.event(
    { date: late.day(4), status: 'PUBLISHED', rehearsal_date: late.day(1), rehearsal_location: 'Sala 2' },
    [[musico3, 'Teclado']],
  );
  const rehearsal = (await sweep()).messages.find((m) => m.event_id === other.id);
  assert.equal(rehearsal.title, 'Lembrete: ensaio amanhã');
  assert.deepEqual(names(rehearsal), ['lem-a-musico3']);
});

test('mudança de ensaio que o app não avisou sai pelo agendamento, depois de parada', async () => {
  const A = await church('var');
  const { admin, musico } = A.who;
  const { zone, day } = zoneAt(12);
  ok(await admin.update('organizations', `id=eq.${A.id}`, { time_zone: zone }));
  const event = await A.event({ date: day(5), status: 'PUBLISHED' }, [[musico, 'Baixo']]);
  ok(await admin.update('events', `id=eq.${event.id}`, { rehearsal_date: day(3) }));
  const mine = async () => (await sweep()).messages.filter((m) => m.event_id === event.id);
  assert.deepEqual(await mine(), [], 'ainda pode estar editando');
  sql(`update private.push_marks set changed_at = now() - interval '4 minutes' where event_id = '${event.id}'`);
  assert.equal((await mine())[0].title, 'Ensaio marcado');
  assert.deepEqual(await mine(), []);
});

test('pode rodar de novo, sem trocar o endereço do servidor', () => {
  const file = readFileSync(new URL('../migrations/20261228001700_avisos_no_celular.sql', import.meta.url));
  execFileSync('docker', ['exec', '-i', 'supabase_db_4worship', 'psql', '-U', 'postgres', '-d', 'postgres', '-q', '-v', 'ON_ERROR_STOP=1'], { input: file, stdio: ['pipe', 'ignore', 'pipe'] });
  assert.equal(sql('select server_url from private.push_settings'), '');
  assert.equal(sql("select count(*) from cron.job where jobname = '4worship-avisos'"), '1');
});
