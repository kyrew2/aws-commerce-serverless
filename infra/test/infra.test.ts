import * as fs from 'fs';
import * as path from 'path';
import * as cdk from 'aws-cdk-lib';
import { Template, Match } from 'aws-cdk-lib/assertions';
import { InfraStack } from '../lib/infra-stack';

const dist = path.join(__dirname, '../../frontend/dist');

describe('InfraStack', () => {
  let template: Template;

  beforeAll(() => {
    // O BucketDeployment exige a pasta do build; cria um stub se ainda não houver build.
    if (!fs.existsSync(dist)) {
      fs.mkdirSync(dist, { recursive: true });
      fs.writeFileSync(path.join(dist, 'index.html'), '<html></html>');
    }
    const app = new cdk.App({ context: { alertEmail: 'teste@example.com' } });
    template = Template.fromStack(new InfraStack(app, 'TestStack'));
  });

  test('evento OrderCreated roteado do EventBridge para SQS', () => {
    template.hasResourceProperties('AWS::Events::Rule', {
      EventPattern: { source: ['silentmusics.orders'], 'detail-type': ['OrderCreated'] },
    });
  });

  test('fila tem DLQ com 3 tentativas', () => {
    template.hasResourceProperties('AWS::SQS::Queue', {
      RedrivePolicy: Match.objectLike({ maxReceiveCount: 3 }),
    });
  });

  test('consumidor SQS reporta falhas parciais', () => {
    template.hasResourceProperties('AWS::Lambda::EventSourceMapping', {
      FunctionResponseTypes: ['ReportBatchItemFailures'],
    });
  });

  test('API tem POST e GET de pedidos', () => {
    template.hasResourceProperties('AWS::ApiGatewayV2::Route', { RouteKey: 'POST /api/orders' });
    template.hasResourceProperties('AWS::ApiGatewayV2::Route', { RouteKey: 'GET /api/orders/{orderId}' });
  });

  test('API tem throttling', () => {
    template.hasResourceProperties('AWS::ApiGatewayV2::Stage', {
      DefaultRouteSettings: { ThrottlingRateLimit: 10, ThrottlingBurstLimit: 20 },
    });
  });

  test('alarme da DLQ e Budget de 20 USD', () => {
    template.resourceCountIs('AWS::CloudWatch::Alarm', 1);
    template.hasResourceProperties('AWS::Budgets::Budget', {
      Budget: Match.objectLike({ BudgetLimit: { Amount: 20, Unit: 'USD' } }),
    });
  });

  test('bucket do site é privado', () => {
    template.hasResourceProperties('AWS::S3::Bucket', {
      PublicAccessBlockConfiguration: Match.objectLike({ BlockPublicAcls: true }),
    });
  });
});import * as fs from 'fs';
import * as path from 'path';
import * as cdk from 'aws-cdk-lib';
import { Template, Match } from 'aws-cdk-lib/assertions';
import { InfraStack } from '../lib/infra-stack';

const dist = path.join(__dirname, '../../frontend/dist');

describe('InfraStack', () => {
  let template: Template;

  beforeAll(() => {
    // O BucketDeployment exige a pasta do build; cria um stub se ainda não houver build.
    if (!fs.existsSync(dist)) {
      fs.mkdirSync(dist, { recursive: true });
      fs.writeFileSync(path.join(dist, 'index.html'), '<html></html>');
    }
    const app = new cdk.App({ context: { alertEmail: 'teste@example.com' } });
    template = Template.fromStack(new InfraStack(app, 'TestStack'));
  });

  test('evento OrderCreated roteado do EventBridge para SQS', () => {
    template.hasResourceProperties('AWS::Events::Rule', {
      EventPattern: { source: ['silentmusics.orders'], 'detail-type': ['OrderCreated'] },
    });
  });

  test('fila tem DLQ com 3 tentativas', () => {
    template.hasResourceProperties('AWS::SQS::Queue', {
      RedrivePolicy: Match.objectLike({ maxReceiveCount: 3 }),
    });
  });

  test('consumidor SQS reporta falhas parciais', () => {
    template.hasResourceProperties('AWS::Lambda::EventSourceMapping', {
      FunctionResponseTypes: ['ReportBatchItemFailures'],
    });
  });

  test('API tem POST e GET de pedidos', () => {
    template.hasResourceProperties('AWS::ApiGatewayV2::Route', { RouteKey: 'POST /api/orders' });
    template.hasResourceProperties('AWS::ApiGatewayV2::Route', { RouteKey: 'GET /api/orders/{orderId}' });
  });

  test('API tem throttling', () => {
    template.hasResourceProperties('AWS::ApiGatewayV2::Stage', {
      DefaultRouteSettings: { ThrottlingRateLimit: 10, ThrottlingBurstLimit: 20 },
    });
  });

  test('alarme da DLQ e Budget de 20 USD', () => {
    template.resourceCountIs('AWS::CloudWatch::Alarm', 1);
    template.hasResourceProperties('AWS::Budgets::Budget', {
      Budget: Match.objectLike({ BudgetLimit: { Amount: 20, Unit: 'USD' } }),
    });
  });

  test('bucket do site é privado', () => {
    template.hasResourceProperties('AWS::S3::Bucket', {
      PublicAccessBlockConfiguration: Match.objectLike({ BlockPublicAcls: true }),
    });
  });
});