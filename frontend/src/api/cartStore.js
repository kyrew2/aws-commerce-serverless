// Carrinho guardado no back-end. A tela atualiza na hora e a gravação segue em segundo plano.
export const MAX_QTD = 99;

export function createCartStore({ cartId, fetchFn = (...args) => fetch(...args) }) {
  const url = `/api/cart/${cartId}`;
  let state = { itens: [], status: 'loading', erro: null }; // status: loading | ready | error
  const listeners = new Set();
  let loading = null;
  let saving = null;
  let dirty = false;

  function setState(patch) {
    state = { ...state, ...patch };
    listeners.forEach((l) => l());
  }

  async function request(options) {
    const res = await fetchFn(url, options);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  function load() {
    loading ??= request()
      .then(({ itens }) => setState({ itens, status: 'ready', erro: null }))
      .catch((err) => {
        console.error(err);
        loading = null; // a próxima ação tenta carregar de novo
        setState({ status: 'error', erro: 'Não deu pra carregar o carrinho.' });
        throw err;
      });
    return loading;
  }

  // Uma gravação por vez: se o carrinho mudar durante o envio, envia a versão mais nova depois.
  // Isso impede que uma requisição antiga chegue por último e desfaça a alteração.
  async function flush() {
    try {
      while (dirty) {
        dirty = false;
        await request({
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ itens: state.itens.map(({ id, qtd }) => ({ id, qtd })) }),
        });
      }
      setState({ erro: null });
    } catch (err) {
      console.error(err);
      dirty = false;
      loading = null;
      await load().catch(() => {}); // volta ao que o servidor tem
      setState({ erro: 'Não deu pra salvar a última alteração do carrinho.' });
    } finally {
      saving = null;
    }
  }

  // Alterações só são aplicadas depois de carregar, para nunca sobrescrever o carrinho salvo.
  async function change(update) {
    try {
      await load();
    } catch {
      return;
    }
    setState({ itens: update(state.itens) });
    dirty = true;
    saving ??= flush();
    await saving;
  }

  const setQtd = (id, qtd) =>
    change((itens) =>
      qtd < 1
        ? itens.filter((i) => i.id !== id)
        : itens.map((i) => (i.id === id ? { ...i, qtd: Math.min(qtd, MAX_QTD) } : i)),
    );

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    load: () => load().catch(() => {}),
    add: (produto) =>
      change((itens) =>
        itens.some((i) => i.id === produto.id)
          ? itens.map((i) => (i.id === produto.id ? { ...i, qtd: Math.min(i.qtd + 1, MAX_QTD) } : i))
          : [...itens, { ...produto, qtd: 1 }],
      ),
    setQtd,
    remove: (id) => setQtd(id, 0),
    clear: () => change(() => []),
  };
}

const KEY = 'silent-musics:cart-id';

/** O navegador guarda só o identificador; o conteúdo do carrinho fica no DynamoDB. */
export function getCartId() {
  try {
    let id = localStorage.getItem(KEY);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(KEY, id);
    }
    return id;
  } catch {
    return crypto.randomUUID(); // sem localStorage: o carrinho vale só para esta visita
  }
}
