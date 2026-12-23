import type { APIGatewayProxyStructuredResultV2 } from 'aws-lambda';

export const resp = (statusCode: number, body: unknown): APIGatewayProxyStructuredResultV2 => ({
  statusCode,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

/** Corpo JSON da requisição, ou `undefined` se for inválido. */
export function parseBody(body: string | undefined): unknown {
  try {
    return JSON.parse(body ?? '{}');
  } catch {
    return undefined;
  }
}
