import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { EventBridgeClient, PutEventsCommand } from '@aws-sdk/client-eventbridge';
import { BatchGetCommand, DynamoDBDocumentClient, PutCommand } from '@aws-sdk/lib-dynamodb';
import type { APIGatewayProxyEventV2, DynamoDBStreamEvent } from 'aws-lambda';
import { mockClient } from 'aws-sdk-client-mock';
import { handler as createOrder } from '../src/handlers/create-order';
import { handler as publishOrder } from '../src/handlers/publish-order';
import { handler as putCart } from '../src/handlers/put-cart';

process.env.PRODUCTS_TABLE = 'products';
const ddb = mockClient(DynamoDBDocumentClient);
const bus = mockClient(EventBridgeClient);
const CART = '3f2b8c1e-9a4d-4e6b-8f1a-2c3d4e5f6a7b';

const request = (body: unknown, pathParameters = {}) =>
  ({ body: JSON.stringify(body), pathParameters }) as unknown as APIGatewayProxyEventV2;

const stream = (...ids: string[]) => ({
  Records: ids.map((id, i) => ({
    dynamodb: { SequenceNumber: String(i + 1), NewImage: { orderId: { S: id }, total: { N: '10' } } },
  })),
}) as unknown as DynamoDBStreamEvent;

beforeEach(() => {
  ddb.reset();
  bus.reset();
  ddb.on(BatchGetCommand).resolves({ Responses: { products: [{ id: 1, album: 'Disco', preco: 189.9 }] } });
});

test('pedido usa o preço do catálogo e não depende do EventBridge', async () => {
  const res = await createOrder(request({
    cliente: { nome: 'Maria', cep: '01001-000' },
    itens: [{ id: 1, qtd: 2, preco: 0.01 }],
  }));
  assert.equal(res.statusCode, 201);
  assert.equal(JSON.parse(res.body!).total, 379.8);
  assert.equal(ddb.commandCalls(PutCommand).length, 1);
  assert.equal(bus.commandCalls(PutEventsCommand).length, 0);
});

test('carrinho recusa produto fora do catálogo e item repetido', async () => {
  const unknown = await putCart(request({ itens: [{ id: 999, qtd: 1 }] }, { cartId: CART }));
  const repeated = await putCart(request({ itens: [{ id: 1, qtd: 1 }, { id: 1, qtd: 1 }] }, { cartId: CART }));
  assert.equal(unknown.statusCode, 400);
  assert.equal(repeated.statusCode, 400);
  assert.equal(ddb.commandCalls(PutCommand).length, 0);
});

test('falha ao publicar devolve o registro para retentativa', async () => {
  bus.on(PutEventsCommand)
    .resolvesOnce({ FailedEntryCount: 0 })
    .resolvesOnce({ FailedEntryCount: 1, Entries: [{ ErrorMessage: 'indisponível' }] });
  const out = await publishOrder(stream('A', 'B', 'C'));
  assert.deepEqual(out.batchItemFailures, [{ itemIdentifier: '2' }]);
  assert.equal(bus.commandCalls(PutEventsCommand).length, 2);
});
