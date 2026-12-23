import * as cdk from 'aws-cdk-lib';
import { Construct } from 'constructs';
import { Alerts } from './constructs/alerts';
import { OrdersPipeline } from './constructs/orders-pipeline';
import { StoreApi } from './constructs/store-api';
import { StoreData } from './constructs/store-data';
import { Site } from './constructs/site';

export class InfraStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    // cdk deploy -c alertEmail=voce@email.com  -> ativa alarmes e Budget por e-mail
    const alerts = new Alerts(this, 'Alerts', {
      email: this.node.tryGetContext('alertEmail'),
      budgetUsd: 20,
    });

    const pipeline = new OrdersPipeline(this, 'Pipeline', { alertsTopic: alerts.topic });
    const data = new StoreData(this, 'Data');
    const storeApi = new StoreApi(this, 'Api', {
      orders: pipeline.table,
      products: data.products,
      carts: data.carts,
    });
    const site = new Site(this, 'Site', { api: storeApi.api });

    new cdk.CfnOutput(this, 'SiteUrl', { value: `https://${site.distribution.distributionDomainName}` });
    new cdk.CfnOutput(this, 'OrdersTableName', { value: pipeline.table.tableName });
    new cdk.CfnOutput(this, 'DlqUrl', { value: pipeline.dlq.queueUrl });
  }
}