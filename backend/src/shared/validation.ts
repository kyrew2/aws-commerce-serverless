import { catalog } from './catalog';

export interface OrderLine { id: number; album: string; qtd: number; preco: number }
export interface ValidOrder {
  cliente: Record<string, string>;
  linhas: OrderLine[];
  total: number;
}

const CAMPOS_CLIENTE = ['nome', 'cep', 'endereco', 'numero', 'complemento', 'bairro', 'cidade', 'estado'] as const;

export function validateOrder(body: any): { ok: true; order: ValidOrder } | { ok: false; message: string } {
  const { cliente, itens } = body ?? {};
  if (typeof cliente?.nome !== 'string' || !cliente.nome.trim()) return { ok: false, message: 'Nome obrigatório' };
  const cep = String(cliente?.cep ?? '').replace(/\D/g, '');
  if (cep.length !== 8) return { ok: false, message: 'CEP inválido' };
  if (!Array.isArray(itens) || itens.length === 0 || itens.length > 50) {
    return { ok: false, message: 'Itens inválidos' };
  }

  const clienteLimpo: Record<string, string> = {};
  for (const campo of CAMPOS_CLIENTE) {
    clienteLimpo[campo] = String(cliente[campo] ?? '').trim().slice(0, 120);
  }
  clienteLimpo.cep = cep;

  let total = 0;
  const linhas: OrderLine[] = [];
  for (const item of itens) {
    const produto = catalog.get(Number(item?.id));
    const qtd = Number(item?.qtd);
    if (!produto || !Number.isInteger(qtd) || qtd < 1 || qtd > 99) {
      return { ok: false, message: `Item inválido: ${item?.id}` };
    }
    linhas.push({ id: produto.id, album: produto.album, qtd, preco: produto.preco });
    total += produto.preco * qtd;
  }
  return { ok: true, order: { cliente: clienteLimpo, linhas, total: Math.round(total * 100) / 100 } };
}