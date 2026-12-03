# Silent Musics — Commerce Serverless na AWS

Loja headless de discos (vinil e CD: metal, rock, punk e emo) publicada na AWS com
**arquitetura serverless**, **back-end orientado a eventos** e **infraestrutura definida
como código (AWS CDK)**. Projeto do **Desafio 1** do Bootcamp.

| | |
|---|---|
| **Loja publicada** | https://dsk9eckvfsiti.cloudfront.net |
| **Repositório** | https://github.com/kyrew2/aws-commerce-serverless |
| **Região AWS** | us-east-1 (N. Virginia) |
| **Custo estimado** | menos de US$ 1 por mês em uso de demonstração (detalhes na seção [Custos](#custos)) |

## Sumário

1. [Visão geral](#visão-geral)
2. [Arquitetura](#arquitetura)
3. [O que foi feito](#o-que-foi-feito)
4. [Tecnologias e serviços utilizados](#tecnologias-e-serviços-utilizados)
5. [Fluxo de um pedido](#fluxo-de-um-pedido)
6. [API](#api)
7. [Modelo de dados e eventos](#modelo-de-dados-e-eventos)
8. [Decisões de arquitetura](#decisões-de-arquitetura)
9. [Segurança](#segurança)
10. [Observabilidade e alertas](#observabilidade-e-alertas)
11. [Custos](#custos)
12. [Estrutura do projeto](#estrutura-do-projeto)
13. [Como implantar](#como-implantar)
14. [Como testar](#como-testar)
15. [Execução local do front-end](#execução-local-do-front-end)
16. [Remover os recursos](#remover-os-recursos)
17. [Problemas encontrados e soluções](#problemas-encontrados-e-soluções)
18. [Limitações e próximos passos](#limitações-e-próximos-passos)

---

## Visão geral

A loja é uma aplicação **headless**: o front-end (React) é totalmente separado do back-end, e os dois
conversam por uma API HTTP. Todo o back-end é **serverless** (sem servidores para administrar, com
cobrança por uso) e a criação de um pedido dispara um **evento** que é processado de forma
**assíncrona**.

**Funcionalidades da loja**

- Vitrine com 8 álbuns, busca por artista ou álbum, filtro por gênero (Metal, Rock, Punk, Emo) e formato (Vinil, CD)
- Ordenação por preço, ano ou nome
- Página de detalhes do produto (`/produto/:id`)
- Favoritos, persistidos no `localStorage` do navegador
- Carrinho com alteração de quantidade, remoção e total
- Checkout com formulário de endereço, que **cria o pedido na API** e mostra o status em tempo real (`processando…` → `confirmado`)

> O checkout é uma **demonstração**: nenhum pagamento real é processado.

## Arquitetura

Resumo da comunicação entre os componentes:

- **Usuário → CloudFront:** todo o tráfego entra por HTTPS no CloudFront.
- **CloudFront → S3:** arquivos estáticos do site (e o `products.json`, com cache de 5 minutos), via Origin Access Control. O bucket é privado.
- **CloudFront → API Gateway:** requisições `/api/*`, **sem cache**, na mesma origem do site (sem CORS).
- **API Gateway → Lambdas (síncrono):** `create-order` (POST) e `get-order` (GET).
- **`create-order` → DynamoDB e EventBridge:** grava o pedido `PENDING` e publica o evento `OrderCreated`.
- **EventBridge → SQS → `process-order` (assíncrono):** uma regra envia o evento a uma fila; a Lambda confirma o pedido.
- **SQS → DLQ:** mensagens que falham 3 vezes vão para a fila de mensagens mortas.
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
- Síncrono: criar pedido (o cliente precisa do número na hora) e consultar status (`GET /api/orders/{id}`).
- Assíncrono: confirmação do pedido via evento, com DLQ.
- O front consulta o status até o pedido ser confirmado.

**4. Confiabilidade do processamento**
- `process-order` **idempotente**: só confirma pedidos `PENDING`; mensagens duplicadas são ignoradas.
- **Falhas parciais de lote** (`ReportBatchItemFailures`): só a mensagem com erro volta para a fila.
- DLQ com retenção de 14 dias e **alarme** quando houver mensagens.

**5. Segurança e validação**
- O servidor **recalcula o preço** pelo catálogo; o preço enviado pelo cliente é ignorado.
- Validação de CEP, quantidades e itens; só campos conhecidos do cliente são gravados, com tamanho limitado.
- `GET` do pedido não devolve dados pessoais.
- **Throttling** no API Gateway, cabeçalhos de segurança no CloudFront e bucket S3 privado.

**6. Cache e custo**
- Camada de cache no CloudFront: assets com cache padrão, catálogo com 5 minutos, API sem cache.
- **AWS Budget de US$ 20/mês** com alertas em 50%, 80% e 100%.
- Logs com retenção de 1 semana, DynamoDB sob demanda e TTL de 7 dias nos pedidos.

**7. Qualidade**
- 7 testes de infraestrutura (Jest + CDK assertions) que verificam EventBridge, SQS/DLQ, falhas parciais, rotas, throttling, alarme, Budget e bucket privado.
- Projeto TypeScript com checagem de tipos no back-end e na infraestrutura.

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
| esbuild | Empacotamento das Lambdas (via `NodejsFunction` do CDK) |

**Infraestrutura (AWS)**

| Camada | Serviço | Função no projeto |
|---|---|---|
| Entrega | **CloudFront** | HTTPS, CDN, cache, proxy de `/api/*`, cabeçalhos de segurança |
| Armazenamento | **S3** (privado, via OAC) | Arquivos estáticos do site |
| API | **API Gateway HTTP** | Rotas `POST /api/orders` e `GET /api/orders/{orderId}`, com throttling |
| Compute | **Lambda** (Node 22, ARM64, 256 MB) | `create-order`, `get-order`, `process-order` |
| Dados | **DynamoDB** (on-demand, TTL) | Pedidos |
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
   1. valida o payload e **recalcula o total pelo catálogo**;
   2. grava o pedido no DynamoDB com `status = PENDING`;
   3. publica o evento `OrderCreated` no EventBridge;
   4. responde `201` com `orderId`, `status` e `total`.
3. **(assíncrono)** Uma regra do EventBridge (`source = silentmusics.orders`, `detail-type = OrderCreated`) entrega o evento à fila SQS.
4. **(assíncrono)** A Lambda `process-order` consome a fila (lotes de até 5) e atualiza o pedido para `CONFIRMED`, gravando `confirmedAt`.
5. **(síncrono)** O front consulta `GET /api/orders/{orderId}` a cada 1,5 s (até ~15 s) e exibe "Pedido confirmado".
6. Se o processamento falhar 3 vezes, a mensagem vai para a **DLQ** e o alarme envia um e-mail.

## API

Base: a própria URL da loja (`/api/...`).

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

**Tabela `OrdersTable` (DynamoDB)** — chave de partição: `orderId` (string)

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
| EventBridge antes do SQS | Permite adicionar novos consumidores do `OrderCreated` (e-mail, estoque) sem alterar o produtor |
| SQS entre o EventBridge e a Lambda | Absorve picos, permite retentativas e isola falhas com a DLQ |
| `process-order` idempotente | O SQS entrega "pelo menos uma vez"; duplicatas não reprocessam pedidos |
| `ReportBatchItemFailures` | Só a mensagem com erro volta, não o lote inteiro |
| CloudFront na frente da API | Mesma origem (sem CORS), HTTPS único e ponto central de cache e segurança |
| `/api/*` sem cache, `products.json` com 5 min | Dados de pedido nunca ficam em cache; o catálogo muda pouco |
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
- **Privilégio mínimo (IAM)** gerado pelo CDK: cada Lambda recebe apenas o acesso de que precisa (`create-order` escreve na tabela e publica no bus; `get-order` só lê; `process-order` lê e atualiza).
- **Privacidade:** `GET /api/orders/{id}` não devolve dados pessoais; pedidos expiram em 7 dias.
- **Sem segredos no repositório:** nenhuma credencial no código; `.gitignore` cobre `.env`, `.aws/` e artefatos de build.

## Observabilidade e alertas

- **Logs** das 3 Lambdas no CloudWatch, com retenção de **1 semana**.
- **Alarme `DlqNotEmpty`:** dispara quando há 1 ou mais mensagens na DLQ (pedido que falhou 3 vezes) e notifica por **SNS (e-mail)**.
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

Cada pedido gera aproximadamente: 1 `POST` + algumas consultas `GET` (o front consulta até 10 vezes), 1 evento, 1 mensagem de fila, 1 escrita e 1 atualização no DynamoDB. Na prática, a maior parte desse volume cabe na camada gratuita.

### Custo observado

No Cost Explorer da conta, os serviços da loja (Lambda, API Gateway, DynamoDB, S3, CloudFront, CloudWatch, EventBridge) apareceram com **US$ 0,00**. O pequeno valor mensal exibido na conta (cerca de US$ 0,58 em novembro) vem do **AWS Config**, que provavelmente faz parte da configuração base da conta do bootcamp (AWS Control Tower) e **não pertence a este projeto**.

### Controles de custo

- **AWS Budget de US$ 20/mês** com alertas em 50%, 80% e 100%.
- **Throttling** no API Gateway, que limita o impacto de tráfego anormal.
- **TTL de 7 dias** nos pedidos e **logs por 1 semana**.
- **Sem recursos fixos:** nenhum NAT Gateway, ElastiCache, banco provisionado, WAF ou domínio pago.
- **Remoção completa** com `npx cdk destroy`.

## Estrutura do projeto

```
frontend/                   React + Vite
  public/products.json      catálogo (fonte também usada pelo back-end para validar preços)
  src/pages/                Home, ProductPage, Checkout, ComoFiz
  src/components/           Header, SearchBar, ProductCard, CartPanel, WishlistPanel, Drawer
  src/context/              estado de carrinho e favoritos
backend/
  src/handlers/             create-order.ts, get-order.ts, process-order.ts
  src/shared/               validation, clients, catalog, events, http
infra/
  bin/infra.ts              entrada do CDK
  lib/infra-stack.ts        compõe os constructs
  lib/constructs/           orders-pipeline, orders-api, site, alerts, node-fn
  test/infra.test.ts        testes de infraestrutura (Jest)
docs/                       diagrama de arquitetura (PNG e fonte Mermaid)
```

## Como implantar

**Pré-requisitos:** Node.js 22+, conta AWS e credenciais configuradas (`aws configure`).

```bash
# 1. Dependências da raiz (esbuild, usado para empacotar as Lambdas)
npm install

# 2. Build do front-end (gera frontend/dist, publicado pelo BucketDeployment)
cd frontend
npm install
npm run build

# 3. Deploy da infraestrutura
cd ../infra
npm install
npx cdk bootstrap                         # apenas na primeira vez por conta/região
npx cdk deploy -c alertEmail=voce@email.com
```

- `alertEmail` é opcional: ativa o e-mail de alertas e o AWS Budget. Depois do deploy, **confirme a assinatura** enviada pelo SNS.
- Outputs do deploy: `SiteUrl` (URL pública), `OrdersTableName` e `DlqUrl`.
- O build do front **precisa** rodar antes do `cdk deploy`.
- O primeiro deploy leva alguns minutos por causa do CloudFront.

## Como testar

```bash
cd infra
npx tsc          # checagem de tipos
npx jest         # 7 testes de infraestrutura

cd ../backend
npx tsc --noEmit # checagem de tipos das Lambdas
```

## Execução local do front-end

```bash
cd frontend
npm install
npm run dev
```

O catálogo carrega localmente, mas o checkout depende de `/api/orders`, que só existe com o back-end implantado.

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
- O catálogo é um arquivo estático empacotado com o back-end; alterar preços exige novo deploy.
- Só há um consumidor do evento `OrderCreated`.
- O checkout é fictício, sem pagamento.

**Próximos passos possíveis**

- **Amazon Cognito:** login, rotas protegidas por JWT e pedidos por usuário.
- Novos consumidores do `OrderCreated`: e-mail de confirmação (SES) e baixa de estoque.
- Catálogo no DynamoDB.
- Testes unitários das Lambdas e logs estruturados com Lambda Powertools.
- Pipeline de deploy com GitHub Actions (OIDC).
- AWS WAF no CloudFront, se o orçamento permitir.