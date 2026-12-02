import { UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { ConditionalCheckFailedException } from '@aws-sdk/client-dynamodb';
import { ddb } from '../shared/clients';

// ASSÍNCRONO: consome OrderCreated via SQS.
// - Idempotente: reentrega da mesma mensagem não reprocessa um pedido já confirmado.
// - Falhas parciais: só as mensagens com erro voltam para a fila (e depois DLQ).
export const handler = async (event: any) => {
  const batchItemFailures: { itemIdentifier: string }[] = [];

  for (const record of event.Records) {
    try {
      const { detail } = JSON.parse(record.body); // corpo = evento do EventBridge
      await ddb.send(new UpdateCommand({
        TableName: process.env.TABLE_NAME,
        Key: { orderId: detail.orderId },
        UpdateExpression: 'SET #s = :c, confirmedAt = :t',
        ConditionExpression: '#s = :p', // só confirma quem está PENDING (e existe)
        ExpressionAttributeNames: { '#s': 'status' },
        ExpressionAttributeValues: { ':c': 'CONFIRMED', ':p': 'PENDING', ':t': new Date().toISOString() },
        ReturnValuesOnConditionCheckFailure: 'ALL_OLD',
      }));
    } catch (err) {
      if (err instanceof ConditionalCheckFailedException && err.Item?.status?.S === 'CONFIRMED') {
        continue; // já processado: mensagem duplicada, ignora
      }
      console.error('Falha ao processar mensagem', record.messageId, err);
      batchItemFailures.push({ itemIdentifier: record.messageId });
    }
  }

  return { batchItemFailures };
};