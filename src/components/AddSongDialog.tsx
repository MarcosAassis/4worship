import React, { useState } from 'react';
import { Check, Guitar, Music } from 'lucide-react';
import { UnifiedMusicResult } from '../types/musicSearch';
import { cifraClubLink, keyFromCifraLink, safeCifraClubUrl } from '../services/cifraClub';
import { formatKey, keyFromA } from '../services/musicKeys';
import { safeCoverUrl } from '../services/songMedia';
import { KeyOptions } from './KeyOptions';
import { Sheet } from './Sheet';

interface AddSongDialogProps {
  item: UnifiedMusicResult;
  onClose: () => void;
  /** Devolver false mantém a janela aberta (a gravação falhou). */
  onSave: (key: string, cifraClubUrl?: string) => Promise<boolean>;
}

const field =
  'w-full min-h-12 rounded-xl border border-slate-200 bg-slate-50 px-3 text-base text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20';

/** Tom de quem salva sem escolher; dá para mudar depois na música. */
const DEFAULT_KEY = 'G';

/** Confirmação antes de levar uma música da busca para o repertório: cifra e tom são opcionais. */
export const AddSongDialog: React.FC<AddSongDialogProps> = ({ item, onClose, onSave }) => {
  const [key, setKey] = useState(DEFAULT_KEY);
  const [link, setLink] = useState(item.cifra.found ? item.cifra.url : '');
  const [saving, setSaving] = useState(false);
  const invalid = Boolean(link.trim()) && !safeCifraClubUrl(link);
  const cover = safeCoverUrl(item.cover);

  const changeLink = (value: string) => {
    setLink(value);
    const found = keyFromCifraLink(value);
    // O link não diz se o tom é menor: se a nota escolhida já é essa, fica como está.
    if (found && keyFromA(key) !== keyFromA(found)) setKey(found);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (invalid || saving) return;
    setSaving(true);
    if (!(await onSave(key, safeCifraClubUrl(link)))) setSaving(false);
  };

  return (
    <Sheet label="Adicionar ao repertório" title="Adicionar ao repertório" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4 overflow-y-auto p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <div className="flex items-center gap-3">
          {cover ? (
            <img src={cover} alt="" className="h-16 w-16 shrink-0 rounded-xl object-cover" />
          ) : (
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700">
              <Music className="h-7 w-7" />
            </div>
          )}
          <div className="min-w-0">
            <p className="break-words text-base font-extrabold leading-tight text-slate-900">{item.title}</p>
            <p className="truncate text-sm text-slate-500">{item.artist}</p>
          </div>
        </div>

        <a
          href={cifraClubLink({ artist: item.artist, title: item.title, cifraClubUrl: link }, key)}
          target="_blank"
          rel="noopener noreferrer"
          className="flex min-h-12 items-center justify-center gap-2 rounded-xl border border-amber-300 bg-amber-50 text-sm font-bold text-amber-800"
        >
          <Guitar className="h-5 w-5" />
          {safeCifraClubUrl(link) ? 'Abrir cifra' : 'Procurar a cifra'}
        </a>

        <div>
          <label htmlFor="add-song-key" className="mb-1 block text-sm font-bold text-slate-700">Tom da música</label>
          <select id="add-song-key" value={key} onChange={(e) => setKey(e.target.value)} className={`${field} font-extrabold`}>
            <KeyOptions />
          </select>
          <p className="mt-1 text-xs text-slate-500">{formatKey(key)}. Se não souber, deixe assim e mude depois.</p>
        </div>

        <div>
          <label htmlFor="add-song-link" className="mb-1 block text-sm font-bold text-slate-700">Link da cifra (opcional)</label>
          <input
            id="add-song-link"
            type="url"
            inputMode="url"
            value={link}
            onChange={(e) => changeLink(e.target.value)}
            aria-invalid={invalid}
            aria-describedby="add-song-link-help"
            placeholder="Cole aqui o link do Cifra Club"
            className={field}
          />
          <p
            id="add-song-link-help"
            className={`mt-1 text-xs ${invalid ? 'font-semibold text-amber-700' : 'text-slate-500'}`}
          >
            {invalid
              ? 'Só vale link de cifraclub.com.br. Corrija ou deixe vazio.'
              : item.cifra.found
                ? 'Achamos esta página. Abra e confira se é a música certa.'
                : 'Não achamos a página. Procure a cifra, copie o endereço e cole aqui, ou salve sem link.'}
          </p>
        </div>

        <button
          type="submit"
          disabled={invalid || saving}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 text-sm font-bold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Check className="h-5 w-5" />
          Salvar no repertório
        </button>
      </form>
    </Sheet>
  );
};
