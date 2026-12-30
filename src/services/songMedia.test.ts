import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatDuration, initials, moveItem, parseDuration, relativeDay, safeCoverUrl, searchText, toSeconds, youtubePlaylist, youtubeVideoId } from './songMedia';

test('capa só do CDN do Spotify', () => {
  assert.equal(safeCoverUrl('https://i.scdn.co/image/ab67616d0000b273'), 'https://i.scdn.co/image/ab67616d0000b273');
  for (const bad of ['http://i.scdn.co/image/a', 'https://i.scdn.co.exemplo.com/image/a', 'https://exemplo.com/a.png', 'javascript:alert(1)', null]) {
    assert.equal(safeCoverUrl(bad), undefined);
  }
});

test('duração', () => {
  assert.equal(toSeconds(271_400), 271);
  assert.equal(toSeconds(null), undefined);
  assert.equal(formatDuration(65), '1:05');
  assert.equal(parseDuration(' 4:30 '), 270);
  for (const bad of ['', '4', '4:75', '0:00', '999:00', 'abc']) assert.equal(parseDuration(bad), undefined);
});

test('dia relativo, iniciais e busca sem acento', () => {
  assert.equal(relativeDay('2026-12-29', '2026-12-29'), 'Hoje');
  assert.equal(relativeDay('2027-01-01', '2026-12-31'), 'Amanhã');
  assert.equal(relativeDay('2027-01-03', '2026-12-29'), 'Em 5 dias');
  assert.equal(relativeDay('2026-12-27', '2026-12-29'), 'Há 2 dias');
  assert.equal(initials('Ana Souza (Você)'), 'AS');
  assert.equal(searchText(' Leão '), 'leao');
});

test('reordenar', () => {
  assert.deepEqual(moveItem([1, 2, 3], 0, 2), [2, 3, 1]);
  assert.deepEqual(moveItem([1, 2, 3], 2, 0), [3, 1, 2]);
  const list = [1, 2];
  assert.equal(moveItem(list, 0, 5), list);
});

test('id do vídeo do YouTube e lista para ouvir', () => {
  const id = 'abcDEF12_-3';
  for (const good of [
    `https://www.youtube.com/watch?v=${id}&t=10`,
    `https://m.youtube.com/watch?list=x&v=${id}`,
    `https://music.youtube.com/watch?v=${id}`,
    `https://youtu.be/${id}?si=abc`,
    `https://youtube.com/shorts/${id}`,
    `https://www.youtube.com/embed/${id}`,
    `https://www.youtube.com/live/${id}`,
  ])
    assert.equal(youtubeVideoId(good), id, good);
  for (const bad of [
    undefined,
    '',
    'abc',
    `javascript://youtu.be/${id}`,
    `https://youtube.com.example.com/watch?v=${id}`,
    `https://example.com/watch?v=${id}`,
    'https://youtu.be/curto',
    `https://youtu.be/${id}x`,
    'https://www.youtube.com/watch?v=abc%2Cdef1234',
    'https://www.youtube.com/playlist?list=PL123',
  ])
    assert.equal(youtubeVideoId(bad), undefined, String(bad));
  assert.deepEqual(youtubePlaylist([`https://youtu.be/${id}`, undefined, 'https://youtu.be/AAAAAAAAAAA']), {
    url: `https://www.youtube.com/watch_videos?video_ids=${id},AAAAAAAAAAA`,
    count: 2,
  });
  assert.equal(youtubePlaylist([undefined, 'https://example.com']), undefined);
});
