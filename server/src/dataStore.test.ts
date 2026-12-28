import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createDataRouter } from './dataStore';

async function start() {
  const dir = await mkdtemp(path.join(tmpdir(), 'dados-'));
  await writeFile(path.join(dir, 'dados-iniciais.json'), JSON.stringify({ songs: [{ id: 'a' }], events: [] }));
  const server = express().use(createDataRouter(dir)).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = server.address() as { port: number };
  return { dir, server, url: `http://127.0.0.1:${port}/data` };
}

const put = (url: string, body: unknown, headers: Record<string, string> = {}) =>
  fetch(url, { method: 'PUT', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });

describe('arquivo de dados', () => {
  it('cria a partir dos dados iniciais e grava as mudanças', async () => {
    const { dir, server, url } = await start();
    assert.deepEqual(await (await fetch(url)).json(), { songs: [{ id: 'a' }], events: [] });
    assert.equal((await put(`${url}/songs`, [{ id: 'b' }])).status, 200);
    const saved = JSON.parse(await readFile(path.join(dir, 'dados.json'), 'utf8'));
    assert.deepEqual(saved, { songs: [{ id: 'b' }], events: [] });
    server.close();
  });

  it('recusa formato inválido e coleção desconhecida', async () => {
    const { server, url } = await start();
    assert.equal((await put(`${url}/songs`, { id: 'b' })).status, 400);
    assert.equal((await put(`${url}/users`, [])).status, 400);
    server.close();
  });

  it('fica indisponível em produção e para outra origem', async () => {
    const { server, url } = await start();
    assert.equal((await put(`${url}/songs`, [], { Origin: 'https://example.com' })).status, 404);
    const before = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    assert.equal((await fetch(url)).status, 404);
    process.env.NODE_ENV = before;
    server.close();
  });
});
