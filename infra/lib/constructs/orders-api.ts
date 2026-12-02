import { Construct } from 'constructs';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as events from 'aws-cdk-lib/aws-events';
import * as apigw from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import { nodeFn } from './node-fn';

export interface OrdersApiProps {
  table: dynamodb.ITable;
  bus: events.IEventBus;
}

/** API HTTP síncrona: criar e consultar pedidos. */
export class OrdersApi extends Construct {
  public readonly api: apigw.HttpApi;

  constructor(scope: Construct, id: string, props: OrdersApiProps) {
    super(scope, id);

    const createOrderFn = nodeFn(this, 'CreateOrderFn', 'create-order.ts', {
      TABLE_NAME: props.table.tableName,
      BUS_NAME: props.bus.eventBusName,
    });
    props.table.grantWriteData(createOrderFn);
    props.bus.grantPutEventsTo(createOrderFn);

    const getOrderFn = nodeFn(this, 'GetOrderFn', 'get-order.ts', {
      TABLE_NAME: props.table.tableName,
    });
    props.table.grantReadData(getOrderFn);

    this.api = new apigw.HttpApi(this, 'HttpApi');
    this.api.addRoutes({
      path: '/api/orders',
      methods: [apigw.HttpMethod.POST],
      integration: new HttpLambdaIntegration('CreateOrderIntegration', createOrderFn),
    });
    this.api.addRoutes({
      path: '/api/orders/{orderId}',
      methods: [apigw.HttpMethod.GET],
      integration: new HttpLambdaIntegration('GetOrderIntegration', getOrderFn),
    });

    // Limite de requisições (proteção contra abuso e contra custo inesperado).
    const stage = this.api.defaultStage!.node.defaultChild as apigw.CfnStage;
    stage.defaultRouteSettings = { throttlingRateLimit: 10, throttlingBurstLimit: 20 };
  }
}