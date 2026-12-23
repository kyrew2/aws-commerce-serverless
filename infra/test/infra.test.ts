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

  test('API tem rotas de catálogo, carrinho e pedidos', () => {
    for (const RouteKey of [
      'GET /api/products', 'GET /api/products/{productId}',
      'GET /api/cart/{cartId}', 'PUT /api/cart/{cartId}',
    ]) {
      template.hasResourceProperties('AWS::ApiGatewayV2::Route', { RouteKey });
    }
    template.hasResourceProperties('AWS::ApiGatewayV2::Route', { RouteKey: 'POST /api/orders' });
    template.hasResourceProperties('AWS::ApiGatewayV2::Route', { RouteKey: 'GET /api/orders/{orderId}' });
  });

  test('tabelas de pedidos, produtos e carrinhos', () => {
    template.resourceCountIs('AWS::DynamoDB::Table', 3);
  });

  test('evento é publicado a partir do stream, com retentativa e DLQ', () => {
    template.hasResourceProperties('AWS::Lambda::EventSourceMapping', {
      StartingPosition: 'TRIM_HORIZON',
      MaximumRetryAttempts: 10,
      FunctionResponseTypes: ['ReportBatchItemFailures'],
      DestinationConfig: { OnFailure: { Destination: Match.anyValue() } },
    });
  });

  test('404 da API não vira index.html', () => {
    template.resourceCountIs('AWS::CloudFront::Function', 0); // bloqueado na conta do bootcamp
    template.hasResourceProperties('AWS::CloudFront::Distribution', {
      DistributionConfig: Match.objectLike({
        CustomErrorResponses: [Match.objectLike({ ErrorCode: 403 })],
      }),
    });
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