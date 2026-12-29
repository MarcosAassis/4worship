import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_FUNCTIONS,
  DEFAULT_POSITIONS,
  functionsOf,
  hasRepertoire,
  MINISTRY_TYPES,
  ministryType,
  roleLabels,
  say,
  typeChangeWarnings,
  usesSongs,
} from './ministry';
import { scaleShareText } from './shareText';
import { suggestPositions } from './autoSchedule';
import { ResendEmailService } from './resendService';
import type { WorshipEvent } from '../types';

const event = (extra: Partial<WorshipEvent> = {}): WorshipEvent => ({
  id: 'e1',
  organizationId: 'o1',
  title: 'Encontro',
  date: '2027-01-03',
  time: '19:00',
  location: 'Salão',
  leaderId: '',
  leaderName: '',
  status: 'PUBLISHED',
  createdAt: '',
  members: [
    {
      id: 'm1',
      userId: 'u1',
      user: { id: 'u1', organizationId: 'o1', name: 'Pessoa Teste', email: '', role: 'MUSICIAN', instruments: [] },
      instrument: 'Ator/Atriz',
      status: 'PENDING',
    },
  ],
  setlist: [{ id: 's1', songId: 'x', assignedKey: 'G', order: 1, song: { id: 'x', title: 'Canção Teste', artist: 'A' } }],
  ...extra,
} as WorshipEvent);

test('sem tipo é música', () => {
  assert.equal(ministryType(undefined), 'music');
  assert.equal(ministryType('outra coisa'), 'music');
});

test('cada tipo tem a sua lista, sem repetir, e a sugestão usa só funções dela', () => {
  for (const { id } of MINISTRY_TYPES) {
    const list = functionsOf(id);
    assert.equal(new Set(list).size, list.length);
    assert.ok(DEFAULT_POSITIONS[id].every((f) => list.includes(f)), id);
  }
  assert.equal(functionsOf('music').length, 22);
  assert.ok(!functionsOf('theater').includes('Vocal Líder'));
  assert.ok(ALL_FUNCTIONS.includes('Recepção'));
});

test('a migração aceita todas as funções do app', async () => {
  const { readFileSync } = await import('node:fs');
  const sql = readFileSync('supabase/migrations/20261228001200_tipos_de_ministerio.sql', 'utf8');
  for (const f of ALL_FUNCTIONS) assert.ok(sql.includes(`'${f}'`), f);
});

test('repertório: música sempre, dança só na apresentação, demais nunca', () => {
  assert.ok(usesSongs('music', {}));
  assert.ok(!usesSongs('dance', {}));
  assert.ok(usesSongs('dance', { purpose: 'presentation' }));
  for (const t of ['theater', 'media', 'other'] as const) {
    assert.ok(!hasRepertoire(t));
    assert.ok(!usesSongs(t, { purpose: 'presentation' }));
  }
});

test('papéis são neutros fora da música', () => {
  assert.equal(roleLabels('music').TEAM_LEADER, 'Líder de louvor');
  assert.equal(roleLabels('media').TEAM_LEADER, 'Líder');
});

test('mensagem do WhatsApp e convite não falam em louvor nem em música fora da música', () => {
  for (const type of ['theater', 'media', 'other', 'dance'] as const) {
    const text = scaleShareText(type, event());
    const html = ResendEmailService.generateScheduleInviteHtml({
      musicianName: 'Pessoa Teste',
      instrument: 'Ator/Atriz',
      event: event(),
      token: 't',
      organizationName: 'Ministério Teste',
      appBaseUrl: 'http://app.test',
      ministryType: type,
    });
    assert.doesNotMatch(text + html.replace(/<!--[\s\S]*?-->/g, ''), /louvor|repertório|música|Canção Teste/i, type);
  }
  assert.match(scaleShareText('music', event()), /ESCALA DE LOUVOR[\s\S]*Repertório:\* 1 músicas/);
  assert.match(scaleShareText('dance', event({ purpose: 'presentation' })), /APRESENTAÇÃO[\s\S]*Músicas:\* 1/);
});

test('sugestão de funções segue o tipo', () => {
  const empty = event({ members: [] });
  assert.deepEqual(
    suggestPositions(empty, [empty], 'theater').positions.map((p) => p.instrument).sort(),
    [...DEFAULT_POSITIONS.theater].sort(),
  );
});

test('trocar o tipo avisa o que fica escondido', () => {
  const users = [{ instruments: ['Vocal Líder' as const] }];
  const warnings = typeChangeWarnings('theater', users, [event()], 2).join(' ');
  assert.match(warnings, /Vocal Líder/);
  assert.match(warnings, /2 músicas/);
  assert.match(warnings, /1 escala ficam guardadas/);
  assert.deepEqual(typeChangeWarnings('music', users, [], 0), []);
});

test('grupos e membros: fora da música o app não diz ministério nem voluntário', () => {
  assert.equal(say('music', 'Sair deste ministério'), 'Sair deste ministério');
  assert.equal(say('theater', 'Ministério: sair deste ministério'), 'Grupo: sair deste grupo');
  assert.equal(roleLabels('theater').MUSICIAN, 'Membro');
  assert.equal(roleLabels('music').MUSICIAN, 'Músico');
});

test('apresentação de dança: alerta de recusa não fala em culto', () => {
  const html = ResendEmailService.generateSubstitutionAlertHtml({
    leaderName: 'Líder Teste',
    musicianName: 'Pessoa Teste',
    instrument: 'Coreógrafo',
    event: event({ purpose: 'presentation' }),
    appBaseUrl: 'http://app.test',
    ministryType: 'dance',
  });
  assert.match(html, /na apresentação/);
  assert.doesNotMatch(html, /no culto/);
});
