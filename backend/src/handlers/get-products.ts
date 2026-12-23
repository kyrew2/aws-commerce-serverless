import { GetCommand, ScanCommand, type ScanCommandOutput } from '@aws-sdk/lib-dynamodb';
import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2 } from 'aws-lambda';
import { ddb } from '../shared/clients';
import { resp } from '../shared/http';
import { isProductId, type Product } from '../shared/products';

// SÍNCRONO: catálogo. GET /api/products (lista) e GET /api/products/{productId} (detalhe).
export const handler = async (event: APIGatewayProxyEventV2): Promise<APIGatewayProxyStructuredResultV2> => {
  const raw = event.pathParameters?.productId;

  if (raw !== undefined) {
    const id = Number(raw);
    if (!isProductId(id)) return resp(400, { message: 'productId inválido' });
    const { Item } = await ddb.send(new GetCommand({ TableName: process.env.PRODUCTS_TABLE, Key: { id } }));
    return Item ? resp(200, Item) : resp(404, { message: 'Produto não encontrado' });
  }

  // Scan é adequado para um catálogo pequeno; com muitos produtos, trocar por Query paginada.
  const products: Product[] = [];
  let startKey: ScanCommandOutput['LastEvaluatedKey'];
  do {
    const out: ScanCommandOutput = await ddb.send(
      new ScanCommand({ TableName: process.env.PRODUCTS_TABLE, ExclusiveStartKey: startKey }),
    );
    products.push(...((out.Items ?? []) as Product[]));
    startKey = out.LastEvaluatedKey;
  } while (startKey);

  return resp(200, products.sort((a, b) => a.id - b.id));
};
