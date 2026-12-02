import products from '../../../frontend/public/products.json';

export interface Product {
  id: number;
  album: string;
  preco: number;
}

// Fonte da verdade dos preços: o servidor nunca confia no preço enviado pelo cliente.
export const catalog = new Map<number, Product>(
  (products as Product[]).map((p) => [p.id, p]),
);