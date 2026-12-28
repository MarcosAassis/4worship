// Apoio aos testes da Fase 2. Só o Supabase LOCAL: chaves lidas na hora, nada gravado.
import assert from 'node:assert/strict';
import { execFileSync, execSync } from 'node:child_process';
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

export const { url, key } = localConfig();
assert.match(url, /^http:\/\/(127\.0\.0\.1|localhost)[:/]/, 'os testes só rodam no Supabase local');

export const run = randomUUID().slice(0, 8);

/** Só para preparar cenários (vencer um link, gravar o segredo), direto no banco local. */
export function sql(statement) {
  return execFileSync(
    'docker',
    ['exec', 'supabase_db_4worship', 'psql', '-U', 'postgres', '-d', 'postgres', '-tAc', statement],
    { encoding: 'utf8' },
  ).trim();
}

async function call(token, method, path, body, prefer) {
  const headers = { apikey: key, 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (prefer) headers.Prefer = prefer;
  const res = await fetch(url + path, { method, headers, body: body && JSON.stringify(body) });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

const rows = 'return=representation';

export function client(token) {
  return {
    token,
    select: (table, query = '') => call(token, 'GET', `/rest/v1/${table}?select=*${query}`),
    insert: (table, data) => call(token, 'POST', `/rest/v1/${table}`, data, rows),
    update: (table, query, data) => call(token, 'PATCH', `/rest/v1/${table}?${query}`, data, rows),
    remove: (table, query) => call(token, 'DELETE', `/rest/v1/${table}?${query}`, undefined, rows),
    rpc: (name, args) => call(token, 'POST', `/rest/v1/rpc/${name}`, args),
  };
}

export async function signUp(label) {
  const email = `${label}-${run}@example.com`;
  const res = await call(null, 'POST', '/auth/v1/signup', {
    email,
    password: `Teste-${randomUUID()}`,
    data: { name: `Teste ${label}` },
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return { ...client(res.body.access_token), email, userId: res.body.user.id };
}

export const ok = (res) => {
  assert.ok(res.status < 300, `esperava sucesso, veio ${res.status} ${JSON.stringify(res.body)}`);
  return res.body;
};
export const denied = (res) =>
  assert.ok([401, 403].includes(res.status), `esperava recusa, veio ${res.status} ${JSON.stringify(res.body)}`);
export const nothing = (res) => assert.deepEqual(ok(res), []);
export const fails = (res, pattern) => {
  assert.ok(res.status >= 400, `esperava erro, veio ${res.status} ${JSON.stringify(res.body)}`);
  assert.match(JSON.stringify(res.body), pattern);
};

/** Data no fuso de São Paulo, com deslocamento em dias. */
export const day = (offset = 0) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(Date.now() + offset * 86_400_000);

/** Igreja com administrador, líder e três músicos com conta. */
export async function buildChurch(label) {
  const names = ['admin', 'lider', 'musico', 'musico2', 'musico3'];
  const people = await Promise.all(names.map((n) => signUp(`${n}-${label}`)));
  const who = Object.fromEntries(names.map((n, i) => [n, people[i]]));
  const id = ok(await who.admin.rpc('create_organization', { p_name: `Igreja ${label} ${run}` }));
  const code = ok(await who.admin.select('organization_invites', `&organization_id=eq.${id}`))[0].code;
  who.admin.memberId = ok(await who.admin.select('members', `&user_id=eq.${who.admin.userId}`))[0].id;
  for (const name of names.slice(1)) {
    who[name].memberId = ok(await who[name].rpc('join_organization', { p_code: code })).member_id;
  }
  ok(await who.admin.rpc('set_member_role', { p_member_id: who.lider.memberId, p_role: 'TEAM_LEADER' }));

  const org = { organization_id: id };
  const song = ok(await who.admin.insert('songs', { ...org, title: 'Exemplo', artist: 'Fictício', default_key: 'G' }))[0];
  const event = async (fields, lines = [[who.musico, 'Baixo']]) => {
    const created = ok(await who.admin.insert('events', { ...org, title: 'Culto', time: '19:00', ...fields }))[0];
    created.lines = [];
    for (const [person, instrument] of lines) {
      created.lines.push(ok(await who.admin.insert('event_members', {
        ...org, event_id: created.id, member_id: person.memberId, instrument,
      }))[0].id);
    }
    ok(await who.admin.insert('setlist_songs', { ...org, event_id: created.id, song_id: song.id, assigned_key: 'Em' }));
    return created;
  };
  return { id, org, code, who, event };
}
