import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { EventBridgeClient } from '@aws-sdk/client-eventbridge';

export const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));
export const eventBridge = new EventBridgeClient({});