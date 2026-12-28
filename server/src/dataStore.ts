// Grava repertório e escalas em um arquivo JSON, apenas para testes locais.
// Em produção fica desligado: sem login, ninguém pode gravar no servidor.
import express, { Request, Response, Router } from 'express';
import { copyFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { isLocalRequest } from './services/email';

const COLLECTIONS = ['songs', 'events'] as const;
type Collection = (typeof COLLECTIONS)[number];
type Data = Record<Collection, unknown[]>;

const defaultDir = () => process.env.DATA_DIR || path.resolve(process.cwd(), 'data');

function sameOrigin(req: Request): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}

export function createDataRouter(dir = defaultDir()): Router {
  const file = path.join(dir, 'dados.json');
  const seed = path.join(dir, 'dados-iniciais.json');
  let queue: Promise<unknown> = Promise.resolve();

  async function read(): Promise<Data> {
    try {
      return JSON.parse(await readFile(file, 'utf8')) as Data;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      await mkdir(dir, { recursive: true });
      await copyFile(seed, file);
      return JSON.parse(await readFile(file, 'utf8')) as Data;
    }
  }

  // Uma operação por vez, para duas gravações não se atropelarem.
  function serial<T>(task: () => Promise<T>): Promise<T> {
    const result = queue.then(task);
    queue = result.catch(() => undefined);
    return result;
  }

  const router = Router();

  router.use('/data', (req: Request, res: Response, next) => {
    if (process.env.NODE_ENV === 'production' || !isLocalRequest(req) || !sameOrigin(req)) {
      res.status(404).json({ error: 'not_found' });
      return;
    }
    next();
  });

  router.get('/data', async (_req, res, next) => {
    try {
      res.json(await serial(read));
    } catch (error) {
      next(error);
    }
  });

  router.put('/data/:collection', express.json({ limit: '5mb' }), async (req, res, next) => {
    const name = req.params.collection as Collection;
    const items: unknown = req.body;
    const valid =
      COLLECTIONS.includes(name) &&
      Array.isArray(items) &&
      items.every((item) => typeof item === 'object' && item !== null && typeof item.id === 'string');
    if (!valid) {
      res.status(400).json({ error: 'invalid_request', message: 'Requisição inválida.' });
      return;
    }
    try {
      await serial(async () => {
        const data = await read();
        data[name] = items;
        await writeFile(`${file}.tmp`, JSON.stringify(data, null, 2));
        await rename(`${file}.tmp`, file);
      });
      res.json({ ok: true });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
