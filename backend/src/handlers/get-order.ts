import { GetCommand } from '@aws-sdk/lib-dynamodb';
import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2 } from 'aws-lambda';
import { ddb } from '../shared/clients';
import { resp } from '../shared/http';

// SÍNCRONO: consulta o status atual do pedido (PENDING -> CONFIRMED).
// Não devolve os dados pessoais do cliente.
export const handler = async (event: APIGatewayProxyEventV2): Promise<APIGatewayProxyStructuredResultV2> => {
  const orderId = String(event.pathParameters?.orderId ?? '').toUpperCase();
  if (!/^[A-F0-9]{8,12}$/.test(orderId)) return resp(400, { message: 'orderId inválido' });

  const { Item } = await ddb.send(new GetCommand({
    TableName: process.env.TABLE_NAME,
    Key: { orderId },
  }));
  if (!Item) return resp(404, { message: 'Pedido não encontrado' });

  const { status, total, itens, createdAt, confirmedAt } = Item;
  return resp(200, { orderId, status, total, itens, createdAt, confirmedAt });
};