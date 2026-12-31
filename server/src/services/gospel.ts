/**
 * O Spotify não filtra gênero em música de forma confiável. Aqui o gospel é reconhecido pelo
 * cantor (lista abaixo e os do repertório do ministério) ou por palavras no nome.
 */
import { normalizeMusicText } from './musicMatching';

const ARTISTS = [
  'Aline Barros', 'Fernandinho', 'Gabriela Rocha', 'Isaias Saad', 'Isadora Pompeo', 'Julliany Souza',
  'Anderson Freire', 'Cassiane', 'Bruna Karla', 'Thalles Roberto', 'Diante do Trono', 'Ana Paula Valadao',
  'Nivea Soares', 'Morada', 'Drops INA', 'fhop music', 'Gabi Sampaio', 'Israel Salazar', 'Kemuel',
  'Sarah Farias', 'Maria Marcal', 'Eli Soares', 'Preto no Branco', 'Theo Rubia', 'Alessandro Vilas Boas',
  'Paulo Cesar Baruk', 'Leonardo Goncalves', 'Regis Danese', 'Damares', 'Midian Lima', 'Valesca Mayssa',
  'Oficina G3', 'Ton Carfi', 'Gerson Rufino', 'Davi Sacer', 'Trazendo a Arca', 'Toque no Altar',
  'Voz da Verdade', 'Kleber Lucas', 'Marquinhos Gomes', 'Lukas Agustinho', 'Rebeca Carvalho',
  'Quatro por Um', 'Ludmila Ferber', 'Mariana Valadao', 'Andre Valadao', 'Soraya Moraes', 'Fernanda Brum',
  'Eyshila', 'Delino Marcal', 'Samuel Messias', 'Weslei Santos', 'Laura Souguellis', 'Harpa Crista',
];

const WORDS = /\b(gospel|worship|louvor|adoracao|ministerio|praise|igreja|church|hillsong)\b/;

const clean = (text: string) => normalizeMusicText(text);

export function isGospel(
  track: { name: string; artist: string; album?: string },
  repertoireArtists: string[] = [],
): boolean {
  if (WORDS.test(clean(`${track.artist} ${track.album ?? ''}`))) return true;
  // Nome inteiro do cantor, entre espaços, para "Morada" não valer para "Namorada".
  const artist = ` ${clean(track.artist)} `;
  return [...ARTISTS, ...repertoireArtists].some((name) => {
    const known = clean(name);
    return known.length > 2 && artist.includes(` ${known} `);
  });
}

/** Todas as palavras (de 3 letras ou mais) aparecem no nome da música ou do cantor. */
export function matchesQuery(track: { name: string; artist: string }, query: string): boolean {
  const words = clean(query).split(' ').filter((w) => w.length > 2);
  const text = clean(`${track.name} ${track.artist}`);
  return words.length > 0 && words.every((w) => text.includes(w));
}
