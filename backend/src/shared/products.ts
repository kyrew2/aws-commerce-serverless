import { BatchGetCommand, type BatchGetCommandInput } from '@aws-sdk/lib-dynamodb';
import { ddb } from './clients';

export interface Product {
  id: number;
  artista: string;
  album: string;
  genero: string;
  formato: string;
  ano: number;
  preco: number;
  capa: string;
  descricao: string;
}

export const isProductId = (id: unknown): id is number =>
  typeof id === 'number' && Number.isSafeInteger(id) && id > 0;

/**
 * Busca no catálogo (DynamoDB) os produtos pedidos. IDs inexistentes ficam de fora do Map.
 * É a fonte da verdade dos preços: o servidor nunca confia no preço enviado pelo cliente.
 */
export async function findProducts(ids: number[]): Promise<Map<number, Product>> {
  const table = process.env.PRODUCTS_TABLE!;
  const found = new Map<number, Product>();
  const unique = [...new Set(ids)];
  if (unique.length === 0) return found;

  let pending: BatchGetCommandInput['RequestItems'] = {
    [table]: { Keys: unique.map((id) => ({ id })) },
  };
  for (let attempt = 0; pending && Object.keys(pending).length > 0; attempt++) {
    if (attempt === 5) throw new Error('Catálogo indisponível (chaves não processadas)');
    if (attempt > 0) await new Promise((r) => setTimeout(r, 50 * 2 ** attempt));
    const out: { Responses?: Record<string, unknown[]>; UnprocessedKeys?: BatchGetCommandInput['RequestItems'] } =
      await ddb.send(new BatchGetCommand({ RequestItems: pending }));
    for (const item of (out.Responses?.[table] ?? []) as Product[]) found.set(item.id, item);
    pending = out.UnprocessedKeys;
  }
  return found;
}
