import React, { useRef, useState } from 'react';
import { newId } from '../services/ids';
import { X, Music, Plus, Check } from 'lucide-react';
import { Song } from '../types';
import { formatKey } from '../services/musicKeys';
import { KeyOptions } from './KeyOptions';
import { safeCifraClubUrl, safeHttpUrl } from '../services/cifraClub';
import { formatDuration, parseDuration } from '../services/songMedia';

interface NewSongModalProps {
  onClose: () => void;
  /** Devolver false mantém o formulário aberto (a gravação falhou). */
  onSave: (song: Song) => void | Promise<boolean>;
  organizationId: string;
  /** Quando informada, o formulário edita esta música em vez de cadastrar outra. */
  song?: Song;
}

export const NewSongModal: React.FC<NewSongModalProps> = ({
  onClose,
  onSave,
  organizationId,
  song,
}) => {
  const [title, setTitle] = useState(song?.title ?? '');
  const [artist, setArtist] = useState(song?.artist ?? '');
  const [defaultKey, setDefaultKey] = useState(song?.defaultKey ?? 'G');
  const [bpm, setBpm] = useState<number | ''>(song?.bpm ?? '');
  const [timeSignature, setTimeSignature] = useState(song ? song.timeSignature ?? '' : '4/4');
  const [cifraClubUrl, setCifraClubUrl] = useState(song?.cifraClubUrl ?? '');
  const [youtubeUrl, setYoutubeUrl] = useState(song?.youtubeUrl ?? '');
  const [spotifyUrl, setSpotifyUrl] = useState(song?.spotifyUrl ?? '');
  const [tagsInput, setTagsInput] = useState(song ? song.tags.join(', ') : 'Adoração, Congregacional');
  const [technicalNotes, setTechnicalNotes] = useState(song?.technicalNotes ?? '');

  const [duration, setDuration] = useState(song?.durationSeconds ? formatDuration(song.durationSeconds) : '');
  const [saving, setSaving] = useState(false);
  const cifraInputRef = useRef<HTMLInputElement>(null);
  // Campo vazio remove o link; preenchido com outro site impede salvar, para não apagar nada sem aviso.
  const cifraInvalid = Boolean(cifraClubUrl.trim()) && !safeCifraClubUrl(cifraClubUrl);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !artist.trim()) {
      alert('Informe o título e o artista da música.');
      return;
    }

    if (cifraInvalid) {
      cifraInputRef.current?.focus();
      return;
    }

    const links = [cifraClubUrl, youtubeUrl, spotifyUrl].map((v) => v.trim()).filter(Boolean);
    if (links.some((link) => !safeHttpUrl(link))) {
      alert('Use apenas links que comecem com http:// ou https://.');
      return;
    }

    const durationSeconds = parseDuration(duration);
    if (duration.trim() && !durationSeconds) {
      alert('Informe a duração em minutos e segundos, por exemplo 4:30.');
      return;
    }

    const tags = tagsInput.split(',').map(t => t.trim()).filter(Boolean);

    const saved: Song = {
      id: song?.id ?? newId('sng'),
      organizationId: song?.organizationId ?? organizationId,
      title: title.trim(),
      artist: artist.trim(),
      defaultKey,
      bpm: bpm ? Number(bpm) : undefined,
      timeSignature: timeSignature.trim() || undefined,
      cifraClubUrl: safeCifraClubUrl(cifraClubUrl),
      youtubeUrl: safeHttpUrl(youtubeUrl),
      spotifyUrl: safeHttpUrl(spotifyUrl),
      tags: tags.length > 0 || song ? tags : ['Adoração'],
      technicalNotes: technicalNotes.trim() || undefined,
      coverUrl: song?.coverUrl,
      durationSeconds,
      updatedAt: new Date().toISOString(),
    };

    setSaving(true);
    const ok = await onSave(saved);
    setSaving(false);
    if (ok !== false) onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-2xl max-h-[92vh] sm:max-h-[88vh] shadow-2xl overflow-hidden my-auto flex flex-col">
        
        {/* Header */}
        <div className="bg-slate-50/90 px-5 py-4 border-b border-slate-200 flex items-center justify-between flex-shrink-0">
          <h3 className="text-sm font-bold text-slate-900 flex items-center space-x-2">
            <div className="w-7 h-7 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center">
              <Music className="w-4 h-4" />
            </div>
            <span>{song ? 'Editar música' : 'Cadastrar Música no Repertório'}</span>
          </h3>
          <button 
            onClick={onClose} 
            className="p-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-400 hover:text-slate-700 border border-slate-200 shadow-xs transition touch-manipulation"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-5 space-y-3.5 text-xs overflow-y-auto flex-1">
          
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Título da Música *</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex: Bondade de Deus, Leão, A Ele a Glória..."
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Artista / Ministério *</label>
              <input
                type="text"
                required
                value={artist}
                onChange={(e) => setArtist(e.target.value)}
                placeholder="Ex: Gabriela Rocha, Isaías Saad, Morada..."
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Tom Original *</label>
              <select
                value={defaultKey}
                onChange={(e) => setDefaultKey(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-indigo-700 font-extrabold focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              >
                <KeyOptions current={defaultKey} />
              </select>
              <p className="mt-1 text-[11px] text-slate-500">{formatKey(defaultKey)}</p>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">BPM (Tempo)</label>
              <input
                type="number"
                value={bpm}
                onChange={(e) => setBpm(e.target.value ? Number(e.target.value) : '')}
                placeholder="Ex: 72"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-900 placeholder-slate-400 focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Compasso</label>
              <input
                type="text"
                value={timeSignature}
                onChange={(e) => setTimeSignature(e.target.value)}
                placeholder="4/4, 6/8, 3/4"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-900 placeholder-slate-400 focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label htmlFor="song-duration" className="block font-bold text-slate-700 mb-1">Duração</label>
              <input
                id="song-duration"
                type="text"
                inputMode="numeric"
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
                placeholder="Ex: 4:30"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-900 placeholder-slate-400 focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Link Cifra Club (opcional)</label>
              <input
                type="url"
                ref={cifraInputRef}
                value={cifraClubUrl}
                aria-invalid={cifraInvalid}
                aria-describedby="cifra-club-help"
                onChange={(e) => setCifraClubUrl(e.target.value)}
                placeholder="https://www.cifraclub.com.br/..."
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
              {cifraInvalid ? (
                <p id="cifra-club-help" role="alert" className="mt-1 text-[11px] font-semibold text-amber-700">
                  Só vale link de cifraclub.com.br. Corrija ou deixe o campo vazio para salvar.
                </p>
              ) : (
                <p id="cifra-club-help" className="mt-1 text-[11px] text-slate-500">Sem link, o botão pesquisa a música no Cifra Club.</p>
              )}
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Link YouTube</label>
              <input
                type="url"
                value={youtubeUrl}
                onChange={(e) => setYoutubeUrl(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=..."
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
            </div>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Link Spotify</label>
            <input
              type="url"
              value={spotifyUrl}
              onChange={(e) => setSpotifyUrl(e.target.value)}
              placeholder="https://open.spotify.com/track/..."
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Tags / Categorias (separadas por vírgula)</label>
            <input
              type="text"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="Adoração, Celebração, Ceia, Congregacional..."
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Observações de arranjo</label>
            <textarea
              rows={3}
              value={technicalNotes}
              onChange={(e) => setTechnicalNotes(e.target.value)}
              placeholder="Ex: Começar só com voz e piano..."
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
          </div>

          {/* Footer */}
          <div className="pt-3 border-t border-slate-200 flex items-center justify-end space-x-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100 font-semibold transition"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex items-center space-x-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-4 py-2 rounded-xl shadow-xs transition touch-manipulation active:scale-95"
            >
              {song ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              <span>{song ? 'Salvar alterações' : 'Salvar Música'}</span>
            </button>
          </div>

        </form>

      </div>
    </div>
  );
};
