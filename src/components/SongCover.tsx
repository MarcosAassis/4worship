import React, { useState } from 'react';
import { Music } from 'lucide-react';
import { Song } from '../types';
import { safeCoverUrl } from '../services/songMedia';

/** Capa do álbum; sem capa (ou se a imagem falhar), um quadro com as cores do 4worship. */
export const SongCover: React.FC<{ song: Pick<Song, 'coverUrl'>; className?: string }> = ({
  song,
  className = 'h-12 w-12',
}) => {
  const url = safeCoverUrl(song.coverUrl);
  const [failed, setFailed] = useState<string | null>(null);

  if (url && failed !== url) {
    return (
      <img
        src={url}
        alt=""
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(url)}
        className={`shrink-0 rounded-xl object-cover ${className}`}
      />
    );
  }
  return (
    <span
      aria-hidden
      className={`flex shrink-0 items-center justify-center rounded-xl bg-linear-to-br from-indigo-500 to-violet-600 text-white ${className}`}
    >
      <Music className="h-2/5 w-2/5" />
    </span>
  );
};
