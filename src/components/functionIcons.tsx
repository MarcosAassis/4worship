// Um desenho para cada função.
import React from 'react';
import {
  Camera, Crown, Drum, Drumstick, Lightbulb, Mic, MicVocal, Piano, Projector, Radio,
  SlidersVertical, Star, Video, Wind,
} from 'lucide-react';
import type { InstrumentType } from '../types';
import { AcousticGuitar, BassGuitar, ElectricGuitar } from './instrumentIcons';

/** A segunda parte distingue as funções que usam o mesmo desenho. */
const ICONS: Partial<Record<InstrumentType, [React.ComponentType<{ className?: string }>, string?]>> = {
  'Vocal Líder': [MicVocal],
  'Backing Vocal': [Mic],
  Violão: [AcousticGuitar],
  Guitarra: [ElectricGuitar],
  Baixo: [BassGuitar],
  'Teclado / Piano': [Piano],
  Bateria: [Drum],
  Percussão: [Drumstick],
  Saxofone: [Wind, 'Sx'],
  Flauta: [Wind, 'Fl'],
  Trompete: [Wind, 'Tp'],
  'Mesa de Som (Áudio)': [SlidersVertical],
  'Transmissão / Live': [Radio],
  'Projeção / Mídia': [Projector],
  Iluminação: [Lightbulb],
  Fotografia: [Camera],
  Vídeo: [Video],
  Ministro: [Star, 'Mi'],
  Pastor: [Star, 'Pr'],
  Líder: [Crown, 'Lí'],
  'Coordenador Musical': [Crown, 'Co'],
};

/** Função sem desenho próprio continua escrita. Com `labeled`, o nome vai sempre ao lado. */
export const FunctionMark: React.FC<{ name: InstrumentType; labeled?: boolean }> = ({ name, labeled }) => {
  const [Icon, tag] = ICONS[name] ?? [];
  return (
    <span title={name} className="inline-flex min-h-7 min-w-7 items-center justify-center gap-1 rounded-md bg-indigo-50 px-1.5 text-[11px] font-bold text-indigo-700">
      {Icon && <Icon className="h-4 w-4 shrink-0" />}
      {!Icon || labeled ? (
        name
      ) : (
        <>
          {tag && <span aria-hidden>{tag}</span>}
          <span className="sr-only">{name}</span>
        </>
      )}
    </span>
  );
};
