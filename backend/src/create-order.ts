import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, PutCommand } from '@aws-sdk/lib-dynamodb';
import { EventBridgeClient, PutEventsCommand } from '@aws-sdk/client-eventbridge';
import { randomUUID } from 'node:crypto';
import products from '../../frontend/public/products.json';

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const eventBridge = new EventBridgeClient({});
const catalog = new Map<number, any>(products.map((p: any) => [p.id, p]));

const resp = (statusCode: number, body: unknown) => ({
  statusCode,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

export const handler = async (event: any) => {
  let body: any;
  try {
    body = JSON.parse(event.body ?? '{}');
  } catch {
    return resp(400, { message: 'JSON inválido' });
  }

  const { cliente, itens } = body;
  if (!cliente?.nome || !cliente?.cep || !Array.isArray(itens) || itens.length === 0 || itens.length > 50) {
    return resp(400, { message: 'Dados do pedido inválidos' });
  }

  let total = 0;
  const linhas = [];
  for (const item of itens) {
    const produto = catalog.get(Number(item.id));
    const qtd = Number(item.qtd);
    if (!produto || !Number.isInteger(qtd) || qtd < 1 || qtd > 99) {
      return resp(400, { message: `Item inválido: ${item.id}` });
    }
    linhas.push({ id: produto.id, album: produto.album, qtd, preco: produto.preco });
    total += produto.preco * qtd;
  }
  total = Math.round(total * 100) / 100;

  const orderId = randomUUID().slice(0, 8).toUpperCase();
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

  const out = await eventBridge.send(new PutEventsCommand({
    Entries: [{
      EventBusName: process.env.BUS_NAME,
      Source: 'silentmusics.orders',
      DetailType: 'OrderCreated',
      Detail: JSON.stringify({ orderId, total }),
    }],
  }));
  if (out.FailedEntryCount) throw new Error('Falha ao publicar evento');

  return resp(201, { orderId, status: 'PENDING', total });
};