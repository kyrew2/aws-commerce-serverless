import { PutEventsCommand } from '@aws-sdk/client-eventbridge';
import type { DynamoDBBatchResponse, DynamoDBStreamEvent } from 'aws-lambda';
import { eventBridge } from '../shared/clients';
import { ORDER_CREATED, ORDER_EVENT_SOURCE } from '../shared/events';

// ASSÍNCRONO: lê o stream da tabela de pedidos e publica OrderCreated no EventBridge.
// Se a publicação falhar, o Lambda reentrega o registro (retentativa automática).
// A entrega é "pelo menos uma vez": a process-order é idempotente e tolera duplicatas.
export const handler = async (event: DynamoDBStreamEvent): Promise<DynamoDBBatchResponse> => {
  for (const record of event.Records) {
    const image = record.dynamodb?.NewImage;
    const orderId = image?.orderId?.S;
    if (!orderId) continue;

    try {
      const out = await eventBridge.send(new PutEventsCommand({
        Entries: [{
          EventBusName: process.env.BUS_NAME,
          Source: ORDER_EVENT_SOURCE,
          DetailType: ORDER_CREATED,
          Detail: JSON.stringify({ orderId, total: Number(image.total?.N) }),
        }],
      }));
      if (out.FailedEntryCount) throw new Error(out.Entries?.[0]?.ErrorMessage ?? 'Entrada rejeitada');
    } catch (err) {
      console.error('Falha ao publicar OrderCreated', orderId, err);
      // Em stream, a reentrega começa no primeiro registro com falha: paramos aqui.
      return { batchItemFailures: [{ itemIdentifier: record.dynamodb!.SequenceNumber! }] };
    }
  }
  return { batchItemFailures: [] };
};
