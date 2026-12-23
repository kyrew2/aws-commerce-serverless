import { GetCommand } from '@aws-sdk/lib-dynamodb';
import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2 } from 'aws-lambda';
import { CART_ID, cartView } from '../shared/cart';
import { ddb } from '../shared/clients';
import { resp } from '../shared/http';
import { findProducts } from '../shared/products';
import type { Item } from '../shared/validation';

// SÍNCRONO: GET /api/cart/{cartId}. Carrinho que ainda não existe é um carrinho vazio.
export const handler = async (event: APIGatewayProxyEventV2): Promise<APIGatewayProxyStructuredResultV2> => {
  const cartId = event.pathParameters?.cartId ?? '';
  if (!CART_ID.test(cartId)) return resp(400, { message: 'cartId inválido' });

  const { Item: cart } = await ddb.send(new GetCommand({
    TableName: process.env.CARTS_TABLE,
    Key: { cartId },
    ConsistentRead: true, // o cliente precisa ler o que acabou de gravar
  }));
  const itens = (cart?.itens ?? []) as Item[];
  return resp(200, cartView(cartId, itens, await findProducts(itens.map((i) => i.id))));
};
