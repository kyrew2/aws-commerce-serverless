import * as cdk from 'aws-cdk-lib';
import { Construct } from 'constructs';
import { createHash } from 'crypto';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as cr from 'aws-cdk-lib/custom-resources';
import * as logs from 'aws-cdk-lib/aws-logs';
import products from '../../../backend/seed/products.json';

/** Catálogo e carrinhos no DynamoDB. O catálogo é carregado a partir de backend/seed. */
export class StoreData extends Construct {
  public readonly products: dynamodb.Table;
  public readonly carts: dynamodb.Table;

  constructor(scope: Construct, id: string) {
    super(scope, id);

    this.products = new dynamodb.Table(this, 'ProductsTable', {
      partitionKey: { name: 'id', type: dynamodb.AttributeType.NUMBER },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    this.carts = new dynamodb.Table(this, 'CartsTable', {
      partitionKey: { name: 'cartId', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      timeToLiveAttribute: 'ttl',
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    this.seed(this.products);
  }

  /** Grava o catálogo no deploy; roda de novo sempre que o products.json mudar. */
  private seed(table: dynamodb.Table) {
    const version = createHash('sha256').update(JSON.stringify(products)).digest('hex').slice(0, 16);
    const toItem = (p: (typeof products)[number]) => ({
      PutRequest: {
        Item: Object.fromEntries(
          Object.entries(p).map(([k, v]) => [k, typeof v === 'number' ? { N: String(v) } : { S: v }]),
        ),
      },
    });

    // BatchWriteItem aceita no máximo 25 itens por chamada.
    for (let i = 0; i < products.length; i += 25) {
      const call: cr.AwsSdkCall = {
        service: 'DynamoDB',
        action: 'batchWriteItem',
        parameters: { RequestItems: { [table.tableName]: products.slice(i, i + 25).map(toItem) } },
        physicalResourceId: cr.PhysicalResourceId.of(`catalog-${version}-${i}`),
      };
      new cr.AwsCustomResource(this, `SeedCatalog${i}`, {
        onCreate: call,
        onUpdate: call,
        policy: cr.AwsCustomResourcePolicy.fromStatements([
          new cdk.aws_iam.PolicyStatement({ actions: ['dynamodb:BatchWriteItem'], resources: [table.tableArn] }),
        ]),
        installLatestAwsSdk: false,
        logGroup: i === 0
          ? new logs.LogGroup(this, 'SeedLogs', {
            retention: logs.RetentionDays.ONE_WEEK,
            removalPolicy: cdk.RemovalPolicy.DESTROY,
          })
          : undefined,
      });
    }
  }
}
