import { isProductId } from './products';

export const MAX_ITENS = 50;
export const MAX_QTD = 99;

export interface Item { id: number; qtd: number }
export interface ValidOrder {
  cliente: Record<string, string>;
  itens: Item[];
}

type Result<T> = { ok: true; value: T } | { ok: false; message: string };

const CAMPOS_CLIENTE = ['nome', 'cep', 'endereco', 'numero', 'complemento', 'bairro', 'cidade', 'estado'] as const;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Valida o formato da lista de itens (a existência no catálogo é checada à parte). */
export function validateItems(itens: unknown): Result<Item[]> {
  if (!Array.isArray(itens) || itens.length > MAX_ITENS) return { ok: false, message: 'Itens inválidos' };

  const value: Item[] = [];
  for (const item of itens) {
    const id = Number(isRecord(item) ? item.id : undefined);
    const qtd = Number(isRecord(item) ? item.qtd : undefined);
    if (!isProductId(id) || !Number.isInteger(qtd) || qtd < 1 || qtd > MAX_QTD) {
      return { ok: false, message: `Item inválido: ${id}` };
    }
    value.push({ id, qtd });
  }
  return { ok: true, value };
}

export function validateOrder(body: unknown): Result<ValidOrder> {
  const { cliente, itens } = isRecord(body) ? body : {};
  if (!isRecord(cliente) || typeof cliente.nome !== 'string' || !cliente.nome.trim()) {
    return { ok: false, message: 'Nome obrigatório' };
  }
  const cep = String(cliente.cep ?? '').replace(/\D/g, '');
  if (cep.length !== 8) return { ok: false, message: 'CEP inválido' };

  const items = validateItems(itens);
  if (!items.ok) return items;
  if (items.value.length === 0) return { ok: false, message: 'Itens inválidos' };

  const clienteLimpo: Record<string, string> = {};
  for (const campo of CAMPOS_CLIENTE) {
    clienteLimpo[campo] = String(cliente[campo] ?? '').trim().slice(0, 120);
  }
  clienteLimpo.cep = cep;

  return { ok: true, value: { cliente: clienteLimpo, itens: items.value } };
}
