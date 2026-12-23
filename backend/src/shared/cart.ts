import type { Product } from './products';
import type { Item } from './validation';

export const CART_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** Resposta do carrinho: itens com os dados atuais do catálogo e total calculado no servidor. */
export function cartView(cartId: string, itens: Item[], products: Map<number, Product>) {
  // Produto que saiu do catálogo simplesmente deixa de aparecer no carrinho.
  const linhas = itens.flatMap(({ id, qtd }) => {
    const produto = products.get(id);
    return produto ? [{ ...produto, qtd }] : [];
  });
  const total = linhas.reduce((soma, l) => soma + l.preco * l.qtd, 0);
  return { cartId, itens: linhas, total: Math.round(total * 100) / 100 };
}
