import test from 'node:test';
import assert from 'node:assert/strict';
import { missingRehearsalDate, rehearsalAfterEvent, rehearsalLabel } from './rehearsal';
import { scaleShareText } from './shareText';
import { eventColumns, diffEvent } from '../cloud/diff';
import { planImport } from '../cloud/importData';
import { inviteHtml, type InviteData } from '../../server/src/services/inviteEmail';
import type { WorshipEvent } from '../types';

const event: WorshipEvent = {
  id: 'e', organizationId: 'o', title: 'Culto', date: '2030-03-10', time: '19:00', location: 'Templo',
  leaderId: '', leaderName: '', status: 'DRAFT', members: [], setlist: [], createdAt: '',
};
const full = { ...event, rehearsalDate: '2030-03-07', rehearsalTime: '20:00', rehearsalLocation: 'Sala 2' };

test('texto do ensaio e do WhatsApp; sem dia não há ensaio', () => {
  assert.match(rehearsalLabel(full)!, /07\/03\/2030 às 20:00 · Sala 2$/);
  assert.match(rehearsalLabel({ rehearsalDate: '2030-03-07' })!, /07\/03\/2030$/);
  assert.equal(rehearsalLabel({ rehearsalTime: '20:00' }), null);
  assert.match(scaleShareText('music', full), /Ensaio: .*07\/03\/2030 às 20:00/);
  assert.doesNotMatch(scaleShareText('music', event), /Ensaio/);
});

test('avisos: horário sem dia e ensaio depois do culto', () => {
  assert.equal(missingRehearsalDate({ rehearsalTime: '20:00' }), true);
  assert.equal(missingRehearsalDate({ rehearsalLocation: ' ' }), false);
  assert.equal(rehearsalAfterEvent(full), false);
  assert.equal(rehearsalAfterEvent({ ...full, rehearsalDate: '2030-03-11' }), true);
});

test('gravação: ausente não vai; remover e ficar sem dia limpam os três', () => {
  assert.ok(!('rehearsal_date' in eventColumns(event)));
  const removed = { ...full, rehearsalDate: '', rehearsalTime: '', rehearsalLocation: '' };
  assert.deepEqual(diffEvent(full, removed).event, { rehearsal_date: null, rehearsal_time: null, rehearsal_location: null });
  const noDate = eventColumns({ ...full, rehearsalDate: '' });
  assert.deepEqual([noDate.rehearsal_date, noDate.rehearsal_time, noDate.rehearsal_location], [null, null, null]);
  const changed = diffEvent(full, { ...full, rehearsalTime: '21:00' });
  assert.deepEqual(changed.event, { rehearsal_time: '21:00' });
  assert.equal(changed.members.changed.length, 0);
});

test('importação leva o ensaio válido e descarta o sem dia', () => {
  const base = { time: '19:00', date: '2030-03-10', members: [], setlist: [] };
  const plan = planImport(
    {
      songs: [],
      events: [
        { ...base, title: 'A', rehearsalDate: '2030-03-07', rehearsalTime: '20:00', rehearsalLocation: 'Sala' },
        { ...base, title: 'B', rehearsalTime: '20:00' },
      ],
    },
    { organizationId: 'o', songs: [], events: [], users: [] },
    () => 'id',
  );
  assert.equal(plan.events[0].rehearsalDate, '2030-03-07');
  assert.equal(plan.events[0].rehearsalTime, '20:00');
  assert.ok(!('rehearsalTime' in plan.events[1]));
  assert.ok(plan.skipped.some((line) => line.includes('ensaio não foi importado')));
});

test('e-mail: ensaio só quando existe, sem link no local', () => {
  const data: InviteData = {
    memberName: 'Ana', instrument: 'Violão', organizationName: 'M', title: 'Culto', date: '2030-03-10', time: '19:00',
    location: '', leaderName: '', setlist: [], link: 'https://app.example.com/#rsvp=x',
  };
  assert.doesNotMatch(inviteHtml(data), /Ensaio/);
  const html = inviteHtml({ ...data, rehearsal: { date: '2030-03-07', time: '20:00:00', location: 'golpe.com <b>' } });
  assert.match(html, /Ensaio: <strong>07\/03\/2030 às 20:00<\/strong>/);
  assert.doesNotMatch(html, /golpe\.com|<b>/);
});
