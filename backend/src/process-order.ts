import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, UpdateCommand } from '@aws-sdk/lib-dynamodb';

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));

export const handler = async (event: any) => {
  for (const record of event.Records) {
    const { detail } = JSON.parse(record.body); // corpo = evento do EventBridge
    await ddb.send(new UpdateCommand({
      TableName: process.env.TABLE_NAME,
      Key: { orderId: detail.orderId },
      UpdateExpression: 'SET #s = :c, confirmedAt = :t',
      ConditionExpression: 'attribute_exists(orderId)',
      ExpressionAttributeNames: { '#s': 'status' },
      ExpressionAttributeValues: { ':c': 'CONFIRMED', ':t': new Date().toISOString() },
    }));
  }
};