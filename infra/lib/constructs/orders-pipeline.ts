import * as cdk from 'aws-cdk-lib';
import { Construct } from 'constructs';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as events from 'aws-cdk-lib/aws-events';
import * as targets from 'aws-cdk-lib/aws-events-targets';
import * as sqs from 'aws-cdk-lib/aws-sqs';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import * as cwActions from 'aws-cdk-lib/aws-cloudwatch-actions';
import * as sns from 'aws-cdk-lib/aws-sns';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import { DynamoEventSource, SqsDlq, SqsEventSource } from 'aws-cdk-lib/aws-lambda-event-sources';
import { nodeFn } from './node-fn';

export interface OrdersPipelineProps {
  alertsTopic: sns.ITopic;
}

/** Pedidos: DynamoDB (stream) -> publish-order -> OrderCreated (EventBridge) -> SQS (+DLQ) -> process-order. */
export class OrdersPipeline extends Construct {
  public readonly table: dynamodb.Table;
  public readonly bus: events.EventBus;
  public readonly dlq: sqs.Queue;

  constructor(scope: Construct, id: string, props: OrdersPipelineProps) {
    super(scope, id);

    this.table = new dynamodb.Table(this, 'OrdersTable', {
      partitionKey: { name: 'orderId', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      timeToLiveAttribute: 'ttl',
      stream: dynamodb.StreamViewType.NEW_IMAGE,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    this.bus = new events.EventBus(this, 'OrdersBus', { eventBusName: 'silent-musics-bus' });

    this.dlq = new sqs.Queue(this, 'OrdersDlq', { retentionPeriod: cdk.Duration.days(14) });
    const queue = new sqs.Queue(this, 'OrdersQueue', {
      visibilityTimeout: cdk.Duration.seconds(60),
      deadLetterQueue: { queue: this.dlq, maxReceiveCount: 3 },
    });

    new events.Rule(this, 'OrderCreatedRule', {
      eventBus: this.bus,
      eventPattern: { source: ['silentmusics.orders'], detailType: ['OrderCreated'] },
      // Se o EventBridge não conseguir entregar à fila, o evento vai para a DLQ.
      targets: [new targets.SqsQueue(queue, { deadLetterQueue: this.dlq })],
    });

    // Publica o evento a partir do que foi gravado (padrão outbox), com retentativa.
    const publishOrderFn = nodeFn(this, 'PublishOrderFn', 'publish-order.ts', {
      BUS_NAME: this.bus.eventBusName,
    });
    this.bus.grantPutEventsTo(publishOrderFn);
    publishOrderFn.addEventSource(new DynamoEventSource(this.table, {
      startingPosition: lambda.StartingPosition.TRIM_HORIZON,
      batchSize: 5,
      retryAttempts: 10,
      reportBatchItemFailures: true,
      onFailure: new SqsDlq(this.dlq),
      // Só pedidos PENDING: a confirmação (status CONFIRMED) e a expiração por TTL não publicam.
      filters: [lambda.FilterCriteria.filter({
        eventName: lambda.FilterRule.or('INSERT', 'MODIFY'),
        dynamodb: { NewImage: { status: { S: lambda.FilterRule.isEqual('PENDING') } } },
      })],
    }));

    const processOrderFn = nodeFn(this, 'ProcessOrderFn', 'process-order.ts', {
      TABLE_NAME: this.table.tableName,
    });
    this.table.grantReadWriteData(processOrderFn);
    processOrderFn.addEventSource(new SqsEventSource(queue, {
      batchSize: 5,
      reportBatchItemFailures: true,
    }));

    // Qualquer mensagem na DLQ = pedido que não foi processado.
    const dlqAlarm = new cloudwatch.Alarm(this, 'DlqNotEmpty', {
      metric: this.dlq.metricApproximateNumberOfMessagesVisible({ period: cdk.Duration.minutes(1) }),
      threshold: 1,
      evaluationPeriods: 1,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
      alarmDescription: 'Há mensagens na DLQ: um pedido não foi publicado ou não foi processado.',
    });
    dlqAlarm.addAlarmAction(new cwActions.SnsAction(props.alertsTopic));
  }
}