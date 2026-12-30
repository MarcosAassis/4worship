// Um desenho para cada função; o nome continua escrito ao lado.
import type React from 'react';
import {
  Camera, Crown, Drum, Drumstick, Guitar, Lightbulb, Mic, MicVocal, Music2, Piano, Projector, Radio,
  SlidersVertical, Star, Video, Wind,
} from 'lucide-react';
import type { InstrumentType } from '../types';

const ICONS: Partial<Record<InstrumentType, React.ComponentType<{ className?: string }>>> = {
  'Vocal Líder': MicVocal,
  'Backing Vocal': Mic,
  Violão: Guitar,
  Guitarra: Guitar,
  Baixo: Guitar,
  'Teclado / Piano': Piano,
  Bateria: Drum,
  Percussão: Drumstick,
  Saxofone: Wind,
  Flauta: Wind,
  Trompete: Wind,
  'Mesa de Som (Áudio)': SlidersVertical,
  'Transmissão / Live': Radio,
  'Projeção / Mídia': Projector,
  Iluminação: Lightbulb,
  Fotografia: Camera,
  Vídeo: Video,
  Ministro: Star,
  Líder: Crown,
  Pastor: Star,
  'Coordenador Musical': Crown,
};

export const functionIcon = (name: InstrumentType) => ICONS[name] ?? Music2;
