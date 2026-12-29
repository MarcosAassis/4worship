// Tipo do ministério: funções, repertório e textos de cada um. Funções puras (o servidor também usa).
import type { InstrumentType, MinistryType, UserRole, WorshipEvent } from '../types';

export const MINISTRY_TYPES: { id: MinistryType; label: string; hint: string; emoji: string; example: string }[] = [
  { id: 'music', label: 'Música', hint: 'Vozes, instrumentos e repertório.', emoji: '🎸', example: 'Ex: Ministério de Louvor Shammah' },
  { id: 'theater', label: 'Teatro', hint: 'Elenco, roteiro e cena. Sem repertório.', emoji: '🎭', example: 'Ex: Grupo de Teatro Shammah' },
  { id: 'media', label: 'Mídia', hint: 'Projeção, transmissão, foto e som. Sem repertório.', emoji: '🎥', example: 'Ex: Grupo de Mídia Shammah' },
  { id: 'dance', label: 'Dança', hint: 'Músicas só nas escalas de apresentação.', emoji: '💃', example: 'Ex: Grupo de Dança Shammah' },
  { id: 'other', label: 'Outros', hint: 'Equipe de apoio e demais. Sem repertório.', emoji: '📋', example: 'Ex: Grupo de Recepção Shammah' },
];

/** Ministérios de antes dos tipos (e o banco sem a migração 001200) são de música. */
export const ministryType = (value?: string | null): MinistryType =>
  MINISTRY_TYPES.find((t) => t.id === value)?.id ?? 'music';

export const typeInfo = (type: MinistryType) => MINISTRY_TYPES.find((t) => t.id === type)!;

export type FunctionGroup = { title: string; functions: InstrumentType[] };

/** Funções de escala. Não são permissões: quem manda no app é o papel (administrador, líder, membro). */
const GROUPS: Record<MinistryType, FunctionGroup[]> = {
  music: [
    { title: 'Vozes', functions: ['Vocal Líder', 'Backing Vocal'] },
    {
      title: 'Instrumentos',
      functions: ['Violão', 'Guitarra', 'Teclado / Piano', 'Baixo', 'Bateria', 'Percussão', 'Saxofone', 'Violino', 'Flauta', 'Trompete'],
    },
    {
      title: 'Técnica e mídia',
      functions: ['Mesa de Som (Áudio)', 'Transmissão / Live', 'Projeção / Mídia', 'Iluminação', 'Fotografia', 'Vídeo'],
    },
    { title: 'Liderança', functions: ['Ministro', 'Líder', 'Pastor', 'Coordenador Musical'] },
  ],
  theater: [
    { title: 'Elenco e criação', functions: ['Diretor', 'Ator/Atriz', 'Roteiro', 'Figurino', 'Cenário'] },
    { title: 'Técnica', functions: ['Sonoplastia', 'Iluminação'] },
  ],
  media: [
    {
      title: 'Mídia',
      functions: ['Projeção / Mídia', 'Transmissão / Live', 'Fotografia', 'Vídeo', 'Mesa de Som (Áudio)', 'Iluminação', 'Redes Sociais'],
    },
  ],
  dance: [
    { title: 'Dança', functions: ['Coreógrafo', 'Dançarino(a)', 'Figurino'] },
    { title: 'Liderança', functions: ['Líder', 'Coordenador'] },
  ],
  other: [{ title: 'Funções', functions: ['Líder', 'Coordenador', 'Apoio', 'Recepção'] }],
};

export const functionGroups = (type: MinistryType) => GROUPS[type];
export const functionsOf = (type: MinistryType): InstrumentType[] => GROUPS[type].flatMap((g) => g.functions);

/** Todas as funções de todos os tipos, sem repetir: o que já está gravado continua aparecendo. */
export const ALL_FUNCTIONS: InstrumentType[] = [...new Set(MINISTRY_TYPES.flatMap((t) => functionsOf(t.id)))];

/** Funções sugeridas quando não há escala anterior para copiar. */
export const DEFAULT_POSITIONS: Record<MinistryType, InstrumentType[]> = {
  music: ['Vocal Líder', 'Violão', 'Teclado / Piano', 'Baixo', 'Bateria'],
  theater: ['Diretor', 'Ator/Atriz', 'Sonoplastia', 'Iluminação'],
  media: ['Projeção / Mídia', 'Transmissão / Live', 'Mesa de Som (Áudio)'],
  dance: ['Coreógrafo', 'Dançarino(a)'],
  other: ['Apoio', 'Recepção'],
};

/** Fora da música o app diz "grupo" no lugar de "ministério" (mesmo gênero: a frase não muda). */
export const say = (type: MinistryType, text: string) =>
  type === 'music' ? text : text.replace(/Ministério/g, 'Grupo').replace(/ministério/g, 'grupo');

/** Só na dança a escala pode ser uma apresentação. */
export const isPresentation = (type: MinistryType, event: Pick<WorshipEvent, 'purpose'>) =>
  type === 'dance' && event.purpose === 'presentation';

/** Tem menu e cadastro de repertório. */
export const hasRepertoire = (type: MinistryType) => type === 'music' || type === 'dance';

/** Esta escala leva músicas? Na dança, só a de apresentação. */
export const usesSongs = (type: MinistryType, event: Pick<WorshipEvent, 'purpose'>) =>
  type === 'music' || (type === 'dance' && event.purpose === 'presentation');

export const roleLabels = (type: MinistryType): Record<UserRole, string> => ({
  ADMIN: 'Administrador',
  TEAM_LEADER: type === 'music' ? 'Líder de louvor' : 'Líder',
  MUSICIAN: type === 'music' ? 'Músico' : 'Membro',
});

/** O que a pessoa precisa saber antes de mudar o tipo. Nada é apagado em nenhum caso. */
export function typeChangeWarnings(
  next: MinistryType,
  users: { instruments: InstrumentType[]; removedAt?: string }[],
  events: Pick<WorshipEvent, 'purpose' | 'setlist' | 'members'>[],
  songCount: number,
): string[] {
  const offered = functionsOf(next);
  const outside = new Set(
    [
      ...users.filter((u) => !u.removedAt).flatMap((u) => u.instruments),
      ...events.flatMap((e) => e.members.map((m) => m.instrument)),
    ].filter((i) => !offered.includes(i)),
  );
  const hidden = events.filter((e) => e.setlist.length && !usesSongs(next, e)).length;
  const scales = hidden === 1 ? '1 escala' : `${hidden} escalas`;
  return [
    outside.size
      ? `Funções que não são deste tipo (${[...outside].join(', ')}) continuam no cadastro e nas escalas.`
      : '',
    !hasRepertoire(next) && songCount
      ? `O repertório (${songCount} ${songCount === 1 ? 'música' : 'músicas'}) fica guardado, mas escondido.`
      : '',
    hidden
      ? next === 'dance'
        ? `As músicas de ${scales} ficam escondidas até a escala ser marcada como Apresentação.`
        : `As músicas de ${scales} ficam guardadas, mas escondidas.`
      : '',
  ].filter(Boolean);
}
