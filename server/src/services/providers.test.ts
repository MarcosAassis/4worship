import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CifraClubSearchProvider, cifraCandidates, cleanTitle } from './cifra';
import { cifraClubLink } from '../../../src/services/cifraClub';
import { MusicSearchService } from './musicSearch';
import { SpotifyService, SpotifyUnavailableError } from './spotify';
import { YoutubeService } from './youtube';

describe('CifraClubSearchProvider', () => {
  const fake = (status: (url: string, method: string) => number) => {
    const calls: string[] = [];
    const provider = new CifraClubSearchProvider(async (url, init) => {
      calls.push(`${init.method} ${url}`);
      assert.equal(init.redirect, 'manual');
      return new Response(null, { status: status(url, String(init.method)) });
    });
    return { provider, calls };
  };

  it('limpa o título e monta o endereço sem acentos', () => {
    assert.equal(cleanTitle('Leão (Ao Vivo)'), 'Leão');
    assert.equal(cleanTitle('Leão - Ao Vivo'), 'Leão');
    assert.equal(cleanTitle('Leão feat. Fulano'), 'Leão');
    assert.deepEqual(cifraCandidates('Legião Urbana', 'Tempo Perdido - Ao Vivo'), [
      'https://www.cifraclub.com.br/legiao-urbana/tempo-perdido/',
    ]);
    assert.ok(cifraCandidates('A & B', 'Santo (Isaías 6)').length <= 4);
    assert.deepEqual(cifraCandidates('../..', '???'), []);
  });

  it('só marca found quando a página existe, pedindo apenas o cabeçalho', async () => {
    const { provider, calls } = fake(() => 200);
    const result = await provider.findCifra('Legião Urbana', 'Tempo Perdido');
    assert.equal(result.found, true);
    assert.equal(result.url, 'https://www.cifraclub.com.br/legiao-urbana/tempo-perdido/');
    assert.deepEqual(calls, ['HEAD https://www.cifraclub.com.br/legiao-urbana/tempo-perdido/']);
  });

  it('tenta a variação seguinte depois de 404', async () => {
    const { provider } = fake((url) => (url.endsWith('/santo/') ? 200 : 404));
    const result = await provider.findCifra('A', 'Santo (Isaías 6)');
    assert.equal(result.url, 'https://www.cifraclub.com.br/a/santo/');
  });

  it('redirecionamento, recusa ou falha de rede caem na pesquisa', async () => {
    for (const provider of [
      fake(() => 301).provider,
      fake(() => 403).provider,
      new CifraClubSearchProvider(async () => {
        throw new Error('network down');
      }),
    ]) {
      const result = await provider.findCifra('Legião Urbana', 'Tempo Perdido');
      assert.equal(result.found, false);
      assert.equal(result.url, result.search_url);
      assert.ok(result.url.includes(encodeURIComponent('Legião Urbana Tempo Perdido')));
    }
  });

  it('usa GET sem ler o conteúdo quando o site não aceita HEAD', async () => {
    const { provider, calls } = fake((_url, method) => (method === 'HEAD' ? 405 : 200));
    assert.equal((await provider.findCifra('A', 'B')).found, true);
    assert.equal(calls.length, 2);
  });
});

describe('YoutubeService fallback', () => {
  it('gera URL de pesquisa quando a API não está configurada', async () => {
    const youtube = new YoutubeService('');
    const result = await youtube.findVideo('Legião Urbana', 'Tempo Perdido');
    assert.equal(result.found, false);
    assert.equal(result.video_id, null);
    assert.ok(result.url.includes('youtube.com/results'));
    assert.ok(result.url.includes('Tempo'));
  });

  it('não quebra o resultado se a API do YouTube falhar', async () => {
    const youtube = new YoutubeService('fake-key', async () => {
      throw new Error('network down');
    });
    const result = await youtube.findVideo('Legião Urbana', 'Tempo Perdido');
    assert.equal(result.found, false);
    assert.ok(result.url.includes('youtube.com/results'));
  });

  it('só marca found quando o vídeo corresponde à música e ao artista', async () => {
    const youtube = new YoutubeService('fake-key', async () =>
      new Response(
        JSON.stringify({
          items: [
            {
              id: { videoId: 'wrong' },
              snippet: { title: 'Outra Música', channelTitle: 'Outro Canal' },
            },
            {
              id: { videoId: 'abc123' },
              snippet: {
                title: 'Legião Urbana - Tempo Perdido (Official Music Video)',
                channelTitle: 'Legião Urbana',
                thumbnails: { high: { url: 'https://i.ytimg.com/vi/abc123/hqdefault.jpg' } },
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const result = await youtube.findVideo('Legião Urbana', 'Tempo Perdido');
    assert.equal(result.found, true);
    assert.equal(result.video_id, 'abc123');
    assert.equal(result.url, 'https://www.youtube.com/watch?v=abc123');
  });
});

describe('SpotifyService errors', () => {
  it('falha de forma explícita sem credenciais', async () => {
    const spotify = new SpotifyService('', '');
    await assert.rejects(() => spotify.searchTracks('tempo perdido'), SpotifyUnavailableError);
  });

  it('propaga indisponibilidade da API', async () => {
    const spotify = new SpotifyService('id', 'secret', async (input) => {
      const url = String(input);
      if (url.includes('accounts.spotify.com')) {
        return new Response(JSON.stringify({ access_token: 't', expires_in: 3600 }), { status: 200 });
      }
      return new Response('boom', { status: 503 });
    });
    await assert.rejects(() => spotify.searchTracks('tempo perdido'), SpotifyUnavailableError);
  });
});

describe('MusicSearchService', () => {
  it('monta resultado unificado mesmo sem cifra/vídeo encontrados', async () => {
    const spotify = new SpotifyService('id', 'secret', async (input) => {
      const url = String(input);
      if (url.includes('accounts.spotify.com')) {
        return new Response(JSON.stringify({ access_token: 't', expires_in: 3600 }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          tracks: {
            items: [
              {
                id: 'sp1',
                name: 'Tempo Perdido',
                preview_url: null,
                external_urls: { spotify: 'https://open.spotify.com/track/sp1' },
                album: { name: 'Dois', images: [{ url: 'https://cover/dois.jpg' }] },
                artists: [{ name: 'Legião Urbana' }],
              },
              {
                id: 'sp1',
                name: 'Tempo Perdido',
                artists: [{ name: 'Legião Urbana' }],
                album: { name: 'Dois', images: [] },
                external_urls: { spotify: 'https://open.spotify.com/track/sp1' },
              },
            ],
          },
        }),
        { status: 200 },
      );
    });

    const cifra = { findCifra: async () => ({ found: false, title: 'Tempo Perdido', artist: 'Legião Urbana', url: 'https://www.cifraclub.com.br/?q=x', search_url: 'https://www.cifraclub.com.br/?q=x' }) };
    const youtube = { findVideo: async () => ({ found: false, video_id: null, url: 'https://www.youtube.com/results?search_query=x', thumbnail: null }) };

    const service = new MusicSearchService(spotify, cifra, youtube);
    const result = await service.search('Tempo Perdido', ['Legião Urbana']);
    assert.equal(result.results.length, 1);
    assert.equal(result.results[0].title, 'Tempo Perdido');
    assert.equal(result.results[0].spotify.id, 'sp1');
    assert.equal(result.results[0].cifra.found, false);
    assert.equal(result.results[0].youtube.found, false);
    assert.ok(result.results[0].match_score >= 0.8);
  });

  it('não impede o resultado se cifra ou youtube falharem', async () => {
    const spotify = new SpotifyService('id', 'secret', async (input) => {
      const url = String(input);
      if (url.includes('accounts.spotify.com')) {
        return new Response(JSON.stringify({ access_token: 't', expires_in: 3600 }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          tracks: {
            items: [
              {
                id: 'sp2',
                name: 'Tempo Perdido',
                artists: [{ name: 'Legião Urbana' }],
                album: { name: 'Dois', images: [] },
                external_urls: { spotify: 'https://open.spotify.com/track/sp2' },
                preview_url: null,
              },
            ],
          },
        }),
        { status: 200 },
      );
    });

    const cifra = { findCifra: async () => { throw new Error('cifra down'); } };
    const youtube = { findVideo: async () => { throw new Error('youtube down'); } };
    const service = new MusicSearchService(spotify, cifra, youtube);
    const result = await service.search('Tempo Perdido', ['Legião Urbana']);
    assert.equal(result.results.length, 1);
    assert.equal(result.results[0].cifra.found, false);
    assert.equal(result.results[0].youtube.found, false);
  });
});

describe('filtro gospel', () => {
  const service = (tracks: Array<[string, string]>) =>
    new MusicSearchService(
      {
        isConfigured: () => true,
        searchTracks: async () =>
          tracks.map(([name, artist]) => ({ id: name, name, artist, album: '', url: '', embedUrl: '', durationMs: 1 })),
      } as unknown as SpotifyService,
      { findCifra: async (artist: string, title: string) => ({ found: false, artist, title, url: '', search_url: '' }) },
      { findVideo: async () => ({ found: false, video_id: null, url: '', thumbnail: null }) },
    );
  const names = async (tracks: Array<[string, string]>, q: string, artists: string[] = []) =>
    (await service(tracks).search(q, artists)).results.map((r) => r.title);

  it('deixa só gospel, reconhecido pela lista, pelo repertório ou pelo nome', async () => {
    const tracks: Array<[string, string]> = [
      ['Algo Novo', 'Kemuel'], ['Algo Novo de Novo', 'Banda do Bairro'], ['Algo Novo Vindo', 'Cantora Local'],
      ['Algo Novo 2', 'Ministério Exemplo'], ['Coisa', 'Namorada'],
    ];
    assert.deepEqual((await names(tracks, 'algo novo')).sort(), ['Algo Novo', 'Algo Novo 2']);
    assert.ok((await names(tracks, 'algo novo', ['Cantora Local'])).includes('Algo Novo Vindo'));
    assert.deepEqual(await names([['Coisa', 'Namorada']], 'coisa'), []);
  });
});

describe('pesquisa do Cifra Club', () => {
  it('não leva "Ao Vivo" na pesquisa, no servidor nem no app', async () => {
    const provider = new CifraClubSearchProvider(async () => new Response(null, { status: 404 }));
    const expected = 'https://www.cifraclub.com.br/?q=Cantor%20Exemplo%20sublime';
    assert.equal((await provider.findCifra('Cantor Exemplo', 'sublime - Ao Vivo')).url, expected);
    assert.equal(cifraClubLink({ artist: 'Cantor Exemplo', title: 'sublime - Ao Vivo' }), expected);
  });
});
