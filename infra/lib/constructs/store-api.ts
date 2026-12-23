import { Construct } from 'constructs';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as apigw from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import { nodeFn } from './node-fn';

export interface StoreApiProps {
  orders: dynamodb.ITable;
  products: dynamodb.ITable;
  carts: dynamodb.ITable;
}

/** API HTTP síncrona: catálogo, carrinho e pedidos. */
export class StoreApi extends Construct {
  public readonly api: apigw.HttpApi;

  constructor(scope: Construct, id: string, props: StoreApiProps) {
    super(scope, id);
    this.api = new apigw.HttpApi(this, 'HttpApi');

    const getProductsFn = nodeFn(this, 'GetProductsFn', 'get-products.ts', {
      PRODUCTS_TABLE: props.products.tableName,
    });
    props.products.grantReadData(getProductsFn);
    this.route(apigw.HttpMethod.GET, '/api/products', getProductsFn);
    this.route(apigw.HttpMethod.GET, '/api/products/{productId}', getProductsFn);

    const cartEnv = { CARTS_TABLE: props.carts.tableName, PRODUCTS_TABLE: props.products.tableName };
    const getCartFn = nodeFn(this, 'GetCartFn', 'get-cart.ts', cartEnv);
    props.carts.grantReadData(getCartFn);
    props.products.grantReadData(getCartFn);
    this.route(apigw.HttpMethod.GET, '/api/cart/{cartId}', getCartFn);

    const putCartFn = nodeFn(this, 'PutCartFn', 'put-cart.ts', cartEnv);
    props.carts.grantWriteData(putCartFn);
    props.products.grantReadData(putCartFn);
    this.route(apigw.HttpMethod.PUT, '/api/cart/{cartId}', putCartFn);

    const createOrderFn = nodeFn(this, 'CreateOrderFn', 'create-order.ts', {
      TABLE_NAME: props.orders.tableName,
      PRODUCTS_TABLE: props.products.tableName,
    });
    props.orders.grantWriteData(createOrderFn);
    props.products.grantReadData(createOrderFn);
    this.route(apigw.HttpMethod.POST, '/api/orders', createOrderFn);

    const getOrderFn = nodeFn(this, 'GetOrderFn', 'get-order.ts', {
      TABLE_NAME: props.orders.tableName,
    });
    props.orders.grantReadData(getOrderFn);
    this.route(apigw.HttpMethod.GET, '/api/orders/{orderId}', getOrderFn);

    // Limite de requisições (proteção contra abuso e contra custo inesperado).
    const stage = this.api.defaultStage!.node.defaultChild as apigw.CfnStage;
    stage.defaultRouteSettings = { throttlingRateLimit: 10, throttlingBurstLimit: 20 };
  }

  private route(method: apigw.HttpMethod, path: string, fn: lambda.IFunction) {
    this.api.addRoutes({
      path,
      methods: [method],
      integration: new HttpLambdaIntegration(`${method}${path}`, fn),
    });
  }
}
