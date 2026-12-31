import React from 'react';
import { ExternalLink } from 'lucide-react';
import { Song } from '../types';
import { cifraClubLink } from '../services/cifraClub';

interface CifraClubButtonProps {
  song: Pick<Song, 'artist' | 'title' | 'cifraClubUrl'>;
  /** Tom em que a cifra deve abrir. */
  tone?: string;
  className?: string;
}

export const CifraClubButton: React.FC<CifraClubButtonProps> = ({ song, tone, className = '' }) => (
  <a
    href={cifraClubLink(song, tone)}
    target="_blank"
    rel="noopener noreferrer"
    onClick={(e) => e.stopPropagation()}
    className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-800 transition hover:bg-amber-100 touch-manipulation ${className}`}
  >
    Abrir no Cifra Club
    <ExternalLink className="h-3 w-3" />
  </a>
);
