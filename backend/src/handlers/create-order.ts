import { PutCommand } from '@aws-sdk/lib-dynamodb';
import { PutEventsCommand } from '@aws-sdk/client-eventbridge';
import { randomUUID } from 'node:crypto';
import { ddb, eventBridge } from '../shared/clients';
import { resp } from '../shared/http';
import { validateOrder } from '../shared/validation';
import { ORDER_CREATED, ORDER_EVENT_SOURCE } from '../shared/events';

// SÍNCRONO: o cliente precisa do orderId na hora. A confirmação é assíncrona (process-order).
export const handler = async (event: any) => {
  let body: unknown;
  try {
    body = JSON.parse(event.body ?? '{}');
  } catch {
    return resp(400, { message: 'JSON inválido' });
  }

  const result = validateOrder(body);
  if (!result.ok) return resp(400, { message: result.message });
  const { cliente, linhas, total } = result.order;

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

  const out = await eventBridge.send(new PutEventsCommand({
    Entries: [{
      EventBusName: process.env.BUS_NAME,
      Source: ORDER_EVENT_SOURCE,
      DetailType: ORDER_CREATED,
      Detail: JSON.stringify({ orderId, total }),
    }],
  }));
  if (out.FailedEntryCount) throw new Error('Falha ao publicar evento');

  return resp(201, { orderId, status: 'PENDING', total });
};