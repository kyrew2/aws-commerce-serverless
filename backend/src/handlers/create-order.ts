import { PutCommand } from '@aws-sdk/lib-dynamodb';
import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2 } from 'aws-lambda';
import { randomUUID } from 'node:crypto';
import { ddb } from '../shared/clients';
import { parseBody, resp } from '../shared/http';
import { findProducts } from '../shared/products';
import { validateOrder } from '../shared/validation';

// SÍNCRONO: o cliente precisa do orderId na hora. A confirmação é assíncrona.
// Esta Lambda faz UMA única escrita: o evento OrderCreated é publicado pela publish-order,
// a partir do stream da tabela. Assim não existe "pedido gravado, mas evento perdido".
export const handler = async (event: APIGatewayProxyEventV2): Promise<APIGatewayProxyStructuredResultV2> => {
  const body = parseBody(event.body);
  if (body === undefined) return resp(400, { message: 'JSON inválido' });

  const result = validateOrder(body);
  if (!result.ok) return resp(400, { message: result.message });
  const { cliente, itens } = result.value;

  const products = await findProducts(itens.map((i) => i.id));
  let total = 0;
  const linhas: { id: number; album: string; qtd: number; preco: number }[] = [];
  for (const { id, qtd } of itens) {
    const produto = products.get(id);
    if (!produto) return resp(400, { message: `Item inválido: ${id}` });
    linhas.push({ id, album: produto.album, qtd, preco: produto.preco });
    total += produto.preco * qtd;
  }
  total = Math.round(total * 100) / 100;

  const orderId = randomUUID().replace(/-/g, '').slice(0, 12).toUpperCase();
  const now = new Date();

  await ddb.send(new PutCommand({
    TableName: process.env.TABLE_NAME,
    Item: {
      orderId,
      status: 'PENDING',
      cliente,
      itens: linhas,
      total,
      createdAt: now.toISOString(),
      ttl: Math.floor(now.getTime() / 1000) + 7 * 24 * 3600, // apaga em 7 dias
    },
    ConditionExpression: 'attribute_not_exists(orderId)',
  }));

  return resp(201, { orderId, status: 'PENDING', total });
};
