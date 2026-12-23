import * as cdk from 'aws-cdk-lib';
import { Construct } from 'constructs';
import * as path from 'path';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as nodejs from 'aws-cdk-lib/aws-lambda-nodejs';
import * as logs from 'aws-cdk-lib/aws-logs';

const BACKEND = path.join(__dirname, '../../../backend');

/** Lambda Node.js padrão do projeto (ARM64, 256 MB, logs com retenção curta). */
export function nodeFn(
  scope: Construct,
  id: string,
  handlerFile: string,
  environment: Record<string, string>,
) {
  return new nodejs.NodejsFunction(scope, id, {
    entry: path.join(BACKEND, 'src/handlers', handlerFile),
    runtime: lambda.Runtime.NODEJS_22_X,
    architecture: lambda.Architecture.ARM_64,
    memorySize: 256,
    timeout: cdk.Duration.seconds(10),
    environment,
    projectRoot: BACKEND, // o esbuild vem das dependências do back-end
    depsLockFilePath: path.join(BACKEND, 'package-lock.json'),
    logGroup: new logs.LogGroup(scope, `${id}Logs`, {
      retention: logs.RetentionDays.ONE_WEEK,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    }),
  });
}