import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCartStore } from '../src/api/cartStore.js';

const ok = (body) => ({ ok: true, json: async () => body });
const disco = { id: 1, preco: 10 };

function fakeServer(initial = []) {
  const server = { itens: initial, puts: [], failPut: false };
  server.fetch = async (_url, options) => {
    await new Promise((r) => setTimeout(r, 5));
    if (options?.method === 'PUT') {
      if (server.failPut) return { ok: false, status: 500 };
      server.itens = JSON.parse(options.body).itens;
      server.puts.push(server.itens);
    }
    return ok({ itens: server.itens });
  };
  return server;
}

test('cliques rápidos não perdem alterações', async () => {
  const server = fakeServer();
  const store = createCartStore({ cartId: 'x', fetchFn: server.fetch });
  await Promise.all([store.add(disco), store.add(disco), store.add(disco)]);
  assert.deepEqual(server.itens, [{ id: 1, qtd: 3 }]);
});

test('adicionar antes de carregar não apaga o carrinho salvo', async () => {
  const server = fakeServer([{ id: 2, qtd: 4 }]);
  const store = createCartStore({ cartId: 'x', fetchFn: server.fetch });
  await store.add(disco);
  assert.deepEqual(server.itens, [{ id: 2, qtd: 4 }, { id: 1, qtd: 1 }]);
});

test('falha ao salvar volta ao estado do servidor e avisa', async (t) => {
  t.mock.method(console, 'error', () => {});
  const server = fakeServer([{ id: 2, qtd: 1 }]);
  server.failPut = true;
  const store = createCartStore({ cartId: 'x', fetchFn: server.fetch });
  await store.add(disco);
  assert.deepEqual(store.getState().itens, [{ id: 2, qtd: 1 }]);
  assert.match(store.getState().erro, /salvar/);
});
