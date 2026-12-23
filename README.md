# Silent Musics: Commerce Serverless na AWS

Loja headless de discos (vinil e CD: metal, rock, punk e emo) publicada na AWS com
**arquitetura serverless**, **back-end orientado a eventos** e **infraestrutura definida
como código (AWS CDK)**.

| | |
|---|---|
| **Loja publicada** | https://dsk9eckvfsiti.cloudfront.net |
| **Repositório** | https://github.com/kyrew2/aws-commerce-serverless |
| **Região AWS** | us-east-1 (N. Virginia) |
| **Custo estimado** | menos de US$ 1 por mês em uso de demonstração (detalhes na seção [Custos](#custos)) |

## Visão geral

A loja é uma aplicação **headless**: o front-end (React) é totalmente separado do back-end, e os dois
conversam por uma API HTTP. Todo o back-end é **serverless** (sem servidores para administrar, com
cobrança por uso) e a criação de um pedido dispara um **evento** que é processado de forma
**assíncrona**.

**Funcionalidades da loja**

- Vitrine com 8 álbuns, busca por artista ou álbum, filtro por gênero (Metal, Rock, Punk, Emo) e formato (Vinil, CD)
- Ordenação por preço, ano ou nome
- Catálogo servido pela API, a partir do DynamoDB
- Página de detalhes do produto (`/produto/:id`)
- Favoritos, persistidos no `localStorage` do navegador
- Carrinho com alteração de quantidade, remoção e total, salvo no back-end (DynamoDB)
- Checkout com formulário de endereço, que **cria o pedido na API** e mostra o status em tempo real (`processando…` → `confirmado`)

> O checkout é uma **demonstração**: nenhum pagamento real é processado.

## Arquitetura

![Diagrama de arquitetura](docs/arquitetura.png)

Resumo da comunicação entre os componentes:

- **Usuário → CloudFront:** todo o tráfego entra por HTTPS no CloudFront.
- **CloudFront → S3:** arquivos estáticos do site, via Origin Access Control. O bucket é privado.
- **CloudFront → API Gateway:** requisições `/api/*` na mesma origem do site (sem CORS). Só o catálogo tem cache (5 minutos).
- **API Gateway → Lambdas (síncrono):** catálogo (`get-products`), carrinho (`get-cart`, `put-cart`) e pedidos (`create-order`, `get-order`).
- **`create-order` → DynamoDB:** grava o pedido `PENDING` e responde.
- **DynamoDB Streams → `publish-order` → EventBridge (assíncrono):** publica `OrderCreated`, com retentativa.
- **EventBridge → SQS → `process-order` (assíncrono):** uma regra envia o evento a uma fila; a Lambda confirma o pedido.
- **DLQ:** recebe o que não pôde ser publicado, entregue à fila ou processado.
- **DLQ → CloudWatch Alarm → SNS:** qualquer mensagem na DLQ envia um e-mail de alerta. O **AWS Budget** também avisa por SNS/e-mail.

## O que foi feito

O projeto evoluiu em etapas:

**1. Base do desafio**
- Loja React publicada em S3 + CloudFront, com infraestrutura toda em CDK.
- Back-end orientado a eventos: Lambda `create-order` → DynamoDB + EventBridge → SQS (com DLQ) → Lambda `process-order`.
- Roteamento `/api/*` pelo próprio CloudFront para o API Gateway.

**2. Reestruturação e boas práticas**
- Stack dividida em **constructs** reutilizáveis (`orders-pipeline`, `orders-api`, `site`, `alerts`, `node-fn`).
- Back-end separado em `handlers/` (uma Lambda por arquivo) e `shared/` (validação, clientes AWS, catálogo, constantes de evento).
- Clientes AWS criados fora do handler, para reaproveitamento entre invocações.

**3. Síncrono e assíncrono**
- Síncrono: catálogo, carrinho, criar pedido (o cliente precisa do número na hora) e consultar status (`GET /api/orders/{id}`).
- Assíncrono: confirmação do pedido via evento, com DLQ.
- O front consulta o status até o pedido ser confirmado.

**4. Confiabilidade do processamento**
- `process-order` **idempotente**: só confirma pedidos `PENDING`; mensagens duplicadas são ignoradas.
- **Falhas parciais de lote** (`ReportBatchItemFailures`): só a mensagem com erro volta para a fila.
- DLQ com retenção de 14 dias e **alarme** quando houver mensagens.

- Publicação do evento desacoplada da requisição (padrão *transactional outbox* com DynamoDB Streams).

**5. Segurança e validação**
- O servidor **recalcula o preço** pelo catálogo; o preço enviado pelo cliente é ignorado.
- Validação de CEP, quantidades e itens; só campos conhecidos do cliente são gravados, com tamanho limitado.
- `GET` do pedido não devolve dados pessoais.
- **Throttling** no API Gateway, cabeçalhos de segurança no CloudFront e bucket S3 privado.

**6. Cache e custo**
- Camada de cache no CloudFront: assets com cache padrão, catálogo com 5 minutos, carrinho e pedidos sem cache.
- **AWS Budget de US$ 20/mês** com alertas em 50%, 80% e 100%.
- Logs com retenção de 1 semana, DynamoDB sob demanda e TTL de 7 dias nos pedidos.

**7. Qualidade**
- Testes de infraestrutura (Jest + CDK assertions), das Lambdas e do carrinho no front (`node:test`).
- TypeScript no back-end e na infraestrutura, com os eventos das Lambdas tipados (`@types/aws-lambda`).

## Tecnologias e serviços utilizados

**Front-end**

| Tecnologia | Versão | Uso |
|---|---|---|
| React | 19 | Interface |
| React Router | 7 | Rotas (`/`, `/produto/:id`, `/checkout`, `/como-fiz`) |
| Vite | 8 | Build e servidor de desenvolvimento |
| Oxlint | 1.x | Lint |

**Back-end**

| Tecnologia | Uso |
|---|---|
| Node.js 22 (TypeScript) | Código das Lambdas |
| AWS SDK v3 (DynamoDB Document Client, EventBridge) | Acesso aos serviços; fornecido pelo runtime da Lambda |
| `@types/aws-lambda` | Tipos dos eventos e respostas das Lambdas |
| esbuild | Empacotamento das Lambdas (via `NodejsFunction` do CDK) |

**Infraestrutura (AWS)**

| Camada | Serviço | Função no projeto |
|---|---|---|
| Entrega | **CloudFront** | HTTPS, CDN, cache, proxy de `/api/*`, cabeçalhos de segurança |
| Armazenamento | **S3** (privado, via OAC) | Arquivos estáticos do site |
| API | **API Gateway HTTP** | Rotas de catálogo, carrinho e pedidos, com throttling |
| Compute | **Lambda** (Node 22, ARM64, 256 MB) | `get-products`, `get-cart`, `put-cart`, `create-order`, `get-order`, `publish-order`, `process-order` |
| Dados | **DynamoDB** (on-demand, Streams, TTL) | Produtos, carrinhos e pedidos |
| Eventos | **EventBridge** (bus `silent-musics-bus`) | Evento `OrderCreated` e regra de roteamento |
| Mensageria | **SQS** + **DLQ** | Fila de processamento e fila de mensagens mortas |
| Observabilidade | **CloudWatch** (logs e alarme) | Logs das Lambdas (1 semana) e alarme da DLQ |
| Notificação | **SNS** | E-mail de alerta |
| Custo | **AWS Budgets** | Limite de US$ 20/mês com avisos |
| IaC | **AWS CDK 2** (TypeScript) | Toda a infraestrutura como código |

**Ferramentas de desenvolvimento:** Jest 30 (+ SWC), `tsx`, TypeScript, AWS CLI, Git/GitHub.

## Fluxo de um pedido

1. O usuário finaliza a compra e o front envia `POST /api/orders`.
2. **(síncrono)** A Lambda `create-order`:
   1. valida o payload e **recalcula o total com os preços da `ProductsTable`**;
   2. grava o pedido com `status = PENDING` (é a única escrita);
   3. responde `201` com `orderId`, `status` e `total`.
3. **(assíncrono)** O DynamoDB Streams entrega o novo registro à `publish-order`, que publica `OrderCreated` no EventBridge. Se falhar, o registro é reentregue (até 10 retentativas).
4. **(assíncrono)** A regra (`source = silentmusics.orders`, `detail-type = OrderCreated`) entrega o evento à fila SQS.
5. **(assíncrono)** A `process-order` consome a fila (lotes de até 5) e atualiza o pedido para `CONFIRMED`, gravando `confirmedAt`.
6. **(síncrono)** O front consulta `GET /api/orders/{orderId}` a cada 1,5 s (até ~15 s) e exibe "Pedido confirmado".
7. Falhas que esgotam as tentativas vão para a **DLQ** e o alarme envia um e-mail.

### Se um pedido ficar `PENDING`

Depois de resolver a causa (veja os logs da `publish-order` ou da `process-order`), republique o evento alterando qualquer atributo do pedido. O stream dispara de novo e a confirmação segue normalmente:

```bash
aws dynamodb update-item --table-name <OrdersTableName> \
  --key '{"orderId":{"S":"<orderId>"}}' \
  --condition-expression "#s = :p" \
  --update-expression "SET republicadoEm = :t" \
  --expression-attribute-names '{"#s":"status"}' \
  --expression-attribute-values '{":p":{"S":"PENDING"},":t":{"S":"agora"}}'
```

Para repetir a republicação do mesmo pedido, use um valor diferente em `:t`.

## API

Base: a própria URL da loja (`/api/...`).

### Catálogo

| Rota | Resposta |
|---|---|
| `GET /api/products` | `200` com a lista de discos |
| `GET /api/products/{productId}` | `200` com o disco, `404` se não existir, `400` se o id for inválido |

### Carrinho

O `cartId` é um UUID gerado pelo navegador, que é a única coisa guardada nele.

| Rota | Comportamento |
|---|---|
| `GET /api/cart/{cartId}` | `200` com itens e total (carrinho novo volta vazio) |
| `PUT /api/cart/{cartId}` | substitui o carrinho; corpo `{ "itens": [ { "id": 1, "qtd": 2 } ] }`. Lista vazia esvazia |

```json
{ "cartId": "3f2b8c1e-9a4d-4e6b-8f1a-2c3d4e5f6a7b", "itens": [ { "id": 1, "album": "Vulgar Display of Power", "preco": 189.9, "qtd": 2 } ], "total": 379.8 }
```

(a resposta real traz todos os campos do produto em cada item)

### `POST /api/orders` — cria um pedido

```json
{
  "cliente": {
    "nome": "Maria Silva", "cep": "01001-000", "endereco": "Praça da Sé",
    "numero": "100", "complemento": "", "bairro": "Sé", "cidade": "São Paulo", "estado": "SP"
  },
  "itens": [ { "id": 1, "qtd": 2 } ]
}
```

Resposta `201`:

```json
{ "orderId": "A1B2C3D4E5F6", "status": "PENDING", "total": 379.8 }
```

| Código | Quando |
|---|---|
| `201` | Pedido criado |
| `400` | JSON inválido, nome ausente, CEP inválido, item inexistente ou quantidade fora de 1–99, mais de 50 itens |
| `429` | Limite de requisições excedido (throttling) |

### `GET /api/orders/{orderId}` — consulta o status

Resposta `200`:

```json
{
  "orderId": "A1B2C3D4E5F6", "status": "CONFIRMED", "total": 379.8,
  "itens": [ { "id": 1, "album": "Vulgar Display of Power", "qtd": 2, "preco": 189.9 } ],
  "createdAt": "2026-12-02T23:30:00.000Z", "confirmedAt": "2026-12-02T23:30:01.000Z"
}
```

`404` se o pedido não existir (ou já tiver expirado pelo TTL) e `400` se o `orderId` for inválido.

## Modelo de dados e eventos

**`ProductsTable`** (chave `id`, número): `artista`, `album`, `genero`, `formato`, `ano`, `preco`, `capa`, `descricao`. A carga inicial vem de `backend/seed/products.json`, gravada no deploy.

**`CartsTable`** (chave `cartId`): `itens` (`id` e `qtd`; nenhum preço é guardado), `updatedAt` e `ttl` de 30 dias.

**`OrdersTable`** (chave `orderId`, com stream `NEW_IMAGE`):

| Atributo | Descrição |
|---|---|
| `orderId` | Identificador de 12 caracteres hexadecimais |
| `status` | `PENDING` ou `CONFIRMED` |
| `cliente` | Dados de entrega (somente campos conhecidos, tamanho limitado) |
| `itens` | Lista com `id`, `album`, `qtd` e `preco` (preço do catálogo do servidor) |
| `total` | Total calculado no servidor |
| `createdAt` / `confirmedAt` | Datas em ISO 8601 |
| `ttl` | Expiração automática em 7 dias |

**Evento `OrderCreated` (EventBridge)**

```json
{
  "source": "silentmusics.orders",
  "detail-type": "OrderCreated",
  "detail": { "orderId": "A1B2C3D4E5F6", "total": 379.8 }
}
```

## Decisões de arquitetura

| Decisão | Motivo |
|---|---|
| Criação do pedido síncrona, confirmação assíncrona | O cliente precisa do `orderId` na hora; o restante não precisa bloquear a resposta |
| Evento publicado pelo DynamoDB Streams, e não pela `create-order` | A requisição faz uma única escrita: não há pedido gravado sem evento, e a retentativa não depende do cliente |
| Carrinho gravado por inteiro (`PUT`) | Idempotente; o front grava uma versão por vez, para uma requisição antiga não sobrescrever a nova |
| Favoritos no `localStorage` | Preferência local do navegador, sem efeito no pedido |
| EventBridge antes do SQS | Permite adicionar novos consumidores do `OrderCreated` (e-mail, estoque) sem alterar o produtor |
| SQS entre o EventBridge e a Lambda | Absorve picos, permite retentativas e isola falhas com a DLQ |
| `process-order` idempotente | O SQS entrega "pelo menos uma vez"; duplicatas não reprocessam pedidos |
| `ReportBatchItemFailures` | Só a mensagem com erro volta, não o lote inteiro |
| CloudFront na frente da API | Mesma origem (sem CORS), HTTPS único e ponto central de cache e segurança |
| Cache só em `/api/products` (5 min) | Carrinho e pedidos nunca ficam em cache; o catálogo muda pouco |
| CloudFront Function para as rotas do React | Os `404` da API chegam ao cliente como `404`, sem virar `index.html` |
| Lambdas ARM64 (Graviton) | Menor custo por tempo de execução |
| DynamoDB on-demand + TTL | Sem custo parado; pedidos de demonstração expiram sozinhos |
| Constructs separados no CDK | Código organizado, testável e reutilizável |
| Preço recalculado no servidor | O cliente nunca define quanto paga |

## Segurança

- **S3 privado:** acesso somente pelo CloudFront (Origin Access Control); o bucket bloqueia todo acesso público.
- **HTTPS obrigatório** em todo o site; a API é acessada somente por HTTPS.
- **Cabeçalhos de segurança** (HSTS, `X-Content-Type-Options`, etc.) via política gerenciada do CloudFront.
- **Throttling** no API Gateway: 10 req/s, com rajada de 20.
- **Validação no servidor:** preço, quantidade (1–99), itens (máx. 50), CEP e campos do cliente.
- **Privilégio mínimo (IAM)** gerado pelo CDK: cada Lambda recebe apenas o acesso de que precisa (por exemplo: `create-order` lê produtos e grava pedidos; só a `publish-order` publica no bus).
- **Carrinho:** quem tiver o `cartId` (UUID aleatório) acessa o carrinho; ele não contém dados pessoais.
- **Privacidade:** `GET /api/orders/{id}` não devolve dados pessoais; pedidos expiram em 7 dias.
- **Sem segredos no repositório:** nenhuma credencial no código; `.gitignore` cobre `.env`, `.aws/` e artefatos de build.

## Observabilidade e alertas

- **Logs** das Lambdas no CloudWatch, com retenção de **1 semana**.
- **Alarme `DlqNotEmpty`:** dispara quando há 1 ou mais mensagens na DLQ (pedido que não foi publicado ou processado) e notifica por **SNS (e-mail)**.
- **AWS Budget mensal de US$ 20:** avisos por e-mail quando o gasto real passa de **50%, 80% e 100%**.
- Para ativar os e-mails, informe `-c alertEmail=voce@email.com` no deploy e **confirme a assinatura** que o SNS envia.

## Custos

Toda a arquitetura é **pay-per-use**: não há servidor, NAT Gateway, banco provisionado nem cache pago. Sem tráfego, o custo é praticamente zero.

> **Os valores abaixo são estimativas** com base nos preços públicos da AWS em us-east-1 e no uso de demonstração. Os preços mudam.

### Custo por serviço

| Serviço | Modelo de cobrança | Camada gratuita | Custo no uso de demonstração |
|---|---|---|---|
| Lambda (ARM64, 256 MB) | por requisição e por GB-segundo | 1 milhão de requisições e 400 mil GB-s por mês | ~US$ 0 |
| API Gateway HTTP | ~US$ 1,00 por milhão de requisições | 1 milhão por mês nos primeiros 12 meses (contas novas) | centavos |
| DynamoDB (on-demand) | por leitura e escrita; armazenamento | 25 GB de armazenamento | centavos |
| EventBridge (eventos personalizados) | ~US$ 1,00 por milhão de eventos | — | centavos |
| SQS | ~US$ 0,40 por milhão de requisições | 1 milhão por mês | ~US$ 0 |
| CloudFront (`PriceClass_100`) | transferência e requisições | 1 TB e 10 milhões de requisições por mês | ~US$ 0 |
| S3 | por GB armazenado e requisições | — | centavos (site com poucos MB) |
| CloudWatch Logs | por GB ingerido | 5 GB por mês | ~US$ 0 |
| CloudWatch Alarm | por alarme por mês | 10 alarmes | ~US$ 0 a US$ 0,10 |
| SNS (e-mail) | por notificação | 1.000 e-mails por mês | US$ 0 |
| AWS Budgets | — | 2 budgets gratuitos | US$ 0 |

### Cenários estimados (por mês)

| Cenário | Pedidos/mês | Custo estimado |
|---|---|---|
| Demonstração e correção do desafio | até ~1.000 | **menos de US$ 1** |
| Uso moderado | ~100.000 | em torno de **US$ 1 a US$ 5** |

Além disso, navegar na loja gera leituras de catálogo (em boa parte atendidas pelo cache) e de carrinho, e cada alteração no carrinho gera uma escrita. As leituras do stream pelo Lambda não são cobradas. Cada pedido gera aproximadamente: 1 `POST` + algumas consultas `GET` (o front consulta até 10 vezes), 1 evento, 1 mensagem de fila, 1 escrita e 1 atualização no DynamoDB. Na prática, a maior parte desse volume cabe na camada gratuita.

### Custo observado

No Cost Explorer da conta, os serviços da loja, na primeira versão (Lambda, API Gateway, DynamoDB, S3, CloudFront, CloudWatch, EventBridge) apareceram com **US$ 0,00**. O pequeno valor mensal exibido na conta (cerca de US$ 0,58 em novembro) vem do **AWS Config**, que provavelmente faz parte da configuração base da conta do bootcamp (AWS Control Tower) e **não pertence a este projeto**.

### Controles de custo

- **AWS Budget de US$ 20/mês** com alertas em 50%, 80% e 100%.
- **Throttling** no API Gateway, que limita o impacto de tráfego anormal.
- **TTL de 7 dias** nos pedidos e **logs por 1 semana**.
- **Sem recursos fixos:** nenhum NAT Gateway, ElastiCache, banco provisionado, WAF ou domínio pago.
- **Remoção completa** com `npx cdk destroy`.

## Estrutura do projeto

```
frontend/                   React + Vite
  src/api/                  cartStore.js (carrinho salvo na API)
  src/pages/                Home, ProductPage, Checkout, ComoFiz
  src/components/           Header, SearchBar, ProductCard, CartPanel, WishlistPanel, Drawer
  src/context/              estado de carrinho e favoritos
backend/
  seed/products.json        carga inicial do catálogo
  src/handlers/             uma Lambda por arquivo
  src/shared/               validation, products, cart, clients, events, http
  test/                     testes das Lambdas
infra/
  bin/infra.ts              entrada do CDK
  lib/infra-stack.ts        compõe os constructs
  lib/constructs/           store-data, store-api, orders-pipeline, site, alerts, node-fn
  test/infra.test.ts        testes de infraestrutura (Jest)
docs/                       diagrama de arquitetura (PNG e fonte SVG)
```

## Como implantar

**Pré-requisitos:** Node.js 22+, conta AWS e credenciais configuradas (`aws configure`).

```bash
# 1. Back-end (inclui o esbuild, usado para empacotar as Lambdas)
cd backend
npm ci

# 2. Build do front-end (gera frontend/dist, publicado pelo BucketDeployment)
cd ../frontend
npm ci
npm run build

# 3. Deploy da infraestrutura
cd ../infra
npm ci
npx cdk bootstrap                         # apenas na primeira vez por conta/região
npx cdk deploy -c alertEmail=voce@email.com
```

- `alertEmail` é opcional: ativa o e-mail de alertas e o AWS Budget. Depois do deploy, **confirme a assinatura** enviada pelo SNS.
- Outputs do deploy: `SiteUrl` (URL pública), `OrdersTableName` e `DlqUrl`.
- O build do front **precisa** rodar antes do `cdk deploy`.
- O catálogo é gravado no deploy e regravado quando `products.json` muda. Remover um disco do arquivo não apaga o item já gravado na tabela.
- O primeiro deploy leva alguns minutos por causa do CloudFront.

## Como testar

```bash
cd backend && npm run typecheck && npm test
cd ../frontend && npm test && npm run lint
cd ../infra && npx tsc && npx jest
```

## Execução local do front-end

A API só existe na AWS. Para rodar o front local contra a loja publicada:

```bash
cd frontend
npm ci
API_URL=https://dsk9eckvfsiti.cloudfront.net npm run dev
```

## Remover os recursos

```bash
cd infra
npx cdk destroy
```

Tabela, bucket e logs usam `RemovalPolicy.DESTROY`, então tudo é removido junto, inclusive o conteúdo do bucket (`autoDeleteObjects`).

## Limitações e próximos passos

**Limitações atuais**

- A URL pública é a do CloudFront (`*.cloudfront.net`); não há domínio próprio.
- Não há autenticação: `POST /api/orders` e `GET /api/orders/{id}` são públicos (o `GET` não retorna dados pessoais, e o `orderId` é aleatório).
- Não há tela de administração do catálogo: a carga vem do `products.json` no deploy.
- O carrinho é por navegador (sem login).
- Só há um consumidor do evento `OrderCreated`.
- O checkout é fictício, sem pagamento.

**Próximos passos possíveis**

- **Amazon Cognito:** login, rotas protegidas por JWT e pedidos por usuário.
- Novos consumidores do `OrderCreated`: e-mail de confirmação (SES) e baixa de estoque.
- Administração do catálogo.
- Logs estruturados com Lambda Powertools.
- Pipeline de deploy com GitHub Actions (OIDC).
- AWS WAF no CloudFront, se o orçamento permitir.