import { Song, WorshipEvent } from '../types';
import { apiUrl } from './apiBase';

export interface FileData {
  songs: Song[];
  events: WorshipEvent[];
}

/** null quando o servidor não oferece o arquivo (ex.: app publicado). */
export async function loadDataFile(): Promise<FileData | null> {
  try {
    const response = await fetch(apiUrl('/api/data'), { signal: AbortSignal.timeout(5000) });
    if (!response.ok) return null;
    const data = (await response.json()) as Partial<FileData>;
    return Array.isArray(data.songs) && Array.isArray(data.events) ? (data as FileData) : null;
  } catch {
    return null;
  }
}

let queue: Promise<unknown> = Promise.resolve();

export function saveDataFile<K extends keyof FileData>(name: K, items: FileData[K]): Promise<boolean> {
  const result = queue.then(async () => {
    try {
      const response = await fetch(apiUrl(`/api/data/${name}`), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(items),
      });
      return response.ok;
    } catch {
      return false;
    }
  });
  queue = result;
  return result;
}
