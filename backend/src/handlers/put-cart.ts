import { PutCommand } from '@aws-sdk/lib-dynamodb';
import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2 } from 'aws-lambda';
import { CART_ID, cartView } from '../shared/cart';
import { ddb } from '../shared/clients';
import { parseBody, resp } from '../shared/http';
import { findProducts } from '../shared/products';
import { validateItems } from '../shared/validation';

const TTL_SECONDS = 30 * 24 * 3600; // carrinho abandonado expira em 30 dias

// SÍNCRONO: PUT /api/cart/{cartId} substitui o carrinho inteiro (idempotente: repetir não duplica).
export const handler = async (event: APIGatewayProxyEventV2): Promise<APIGatewayProxyStructuredResultV2> => {
  const cartId = event.pathParameters?.cartId ?? '';
  if (!CART_ID.test(cartId)) return resp(400, { message: 'cartId inválido' });

  const body = parseBody(event.body);
  if (body === undefined) return resp(400, { message: 'JSON inválido' });

  const result = validateItems((body as { itens?: unknown } | null)?.itens);
  if (!result.ok) return resp(400, { message: result.message });
  const itens = result.value;
  if (new Set(itens.map((i) => i.id)).size !== itens.length) return resp(400, { message: 'Item repetido' });

  const products = await findProducts(itens.map((i) => i.id));
  const unknown = itens.find((i) => !products.has(i.id));
  if (unknown) return resp(400, { message: `Item inválido: ${unknown.id}` });

  const now = new Date();
  await ddb.send(new PutCommand({
    TableName: process.env.CARTS_TABLE,
    Item: { cartId, itens, updatedAt: now.toISOString(), ttl: Math.floor(now.getTime() / 1000) + TTL_SECONDS },
  }));
  return resp(200, cartView(cartId, itens, products));
};
