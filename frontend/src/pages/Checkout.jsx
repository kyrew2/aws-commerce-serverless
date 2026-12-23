import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '../context/StoreContext';
import './Checkout.css';

function formatarPreco(valor) {
  return valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

const CAMPOS_INICIAIS = {
  nome: '',
  cep: '',
  endereco: '',
  numero: '',
  complemento: '',
  bairro: '',
  cidade: '',
  estado: '',
};

export function Checkout() {
  const { cart, cartStatus, clearCart } = useStore();
  const [dados, setDados] = useState(CAMPOS_INICIAIS);
  const [pedidoConfirmado, setPedidoConfirmado] = useState(false);
  const [numeroPedido, setNumeroPedido] = useState(null);
    const [statusPedido, setStatusPedido] = useState('PENDING');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState(null);

  const total = cart.reduce((soma, item) => soma + item.preco * item.qtd, 0);

  useEffect(() => {
    if (!numeroPedido || statusPedido === 'CONFIRMED') return;
    let tentativas = 0;
    const timer = setInterval(async () => {
      tentativas += 1;
      try {
        const res = await fetch(`/api/orders/${numeroPedido}`);
        if (res.ok) {
          const { status } = await res.json();
          if (status === 'CONFIRMED') setStatusPedido('CONFIRMED');
        }
      } catch (err) {
        console.error(err);
      }
      if (tentativas >= 10) clearInterval(timer);
    }, 1500);
    return () => clearInterval(timer);
  }, [numeroPedido, statusPedido]);

  function onCampoChange(campo) {
    return (e) => setDados((atual) => ({ ...atual, [campo]: e.target.value }));
  }

async function onConfirmar(e) {
  e.preventDefault();
  setEnviando(true);
  setErro(null);
  try {
    const res = await fetch('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cliente: dados,
        itens: cart.map(({ id, qtd }) => ({ id, qtd })),
      }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const pedido = await res.json();
    setNumeroPedido(pedido.orderId);
    setPedidoConfirmado(true);
    clearCart();
  } catch (err) {
    console.error(err);
    setErro('Não foi possível finalizar o pedido. Tente novamente.');
  } finally {
    setEnviando(false);
  }
}
 if (pedidoConfirmado) {
    return (
      <main className="checkout checkout--success">
        <p className="checkout__success-icon">✓</p>
        <h1>{statusPedido === 'CONFIRMED' ? 'Pedido confirmado' : 'Pedido recebido'}</h1>
        <p className="checkout__order-number">Pedido nº {numeroPedido}</p>
        <p className="checkout__note">
          Status: {statusPedido === 'CONFIRMED' ? 'confirmado' : 'processando…'}
        </p>
        <Link to="/" className="btn btn--outline checkout__back">
          Voltar à loja
        </Link>
      </main>
    );
  }

  if (cartStatus === 'loading') {
    return (
      <main className="checkout">
        <p className="checkout__empty">Carregando carrinho...</p>
      </main>
    );
  }

  if (cart.length === 0) {
    return (
      <main className="checkout">
        <p className="checkout__empty">Seu carrinho está vazio.</p>
        <Link to="/" className="btn btn--outline checkout__back">
          Voltar à loja
        </Link>
      </main>
    );
  }

  return (
    <main className="checkout">
      <h1>Finalizar compra</h1>
      <p className="checkout__aviso">
        Checkout fictício para fins do desafio.
      </p>

      <div className="checkout__content">
        <form className="checkout__form" onSubmit={onConfirmar}>
          <h2>Endereço de entrega</h2>

          <label>
            Nome completo
            <input
              type="text"
              required
              value={dados.nome}
              onChange={onCampoChange('nome')}
            />
          </label>

          <div className="checkout__row">
            <label>
              CEP
              <input
                type="text"
                required
                value={dados.cep}
                onChange={onCampoChange('cep')}
                placeholder="00000-000"
              />
            </label>
            <label>
              Número
              <input
                type="text"
                required
                value={dados.numero}
                onChange={onCampoChange('numero')}
              />
            </label>
          </div>

          <label>
            Endereço
            <input
              type="text"
              required
              value={dados.endereco}
              onChange={onCampoChange('endereco')}
              placeholder="Rua, avenida..."
            />
          </label>

          <label>
            Complemento (opcional)
            <input
              type="text"
              value={dados.complemento}
              onChange={onCampoChange('complemento')}
              placeholder="Apto, bloco..."
            />
          </label>

          <label>
            Bairro
            <input
              type="text"
              required
              value={dados.bairro}
              onChange={onCampoChange('bairro')}
            />
          </label>

          <div className="checkout__row">
            <label>
              Cidade
              <input
                type="text"
                required
                value={dados.cidade}
                onChange={onCampoChange('cidade')}
              />
            </label>
            <label>
              Estado
              <input
                type="text"
                required
                maxLength={2}
                value={dados.estado}
                onChange={(e) => onCampoChange('estado')({ target: { value: e.target.value.toUpperCase() } })}
                placeholder="UF"
              />
            </label>
          </div>

          {erro && <p role="alert">{erro}</p>}

          <button
          type="submit"
          className="btn btn--primary checkout__confirm"
          disabled={enviando}
          >
          {enviando ? 'Enviando…' : `Confirmar pedido — ${formatarPreco(total)}`}
          </button>
        </form>

        <aside className="checkout__summary">
          <h2>Resumo do pedido</h2>
          <ul>
            {cart.map((item) => (
              <li key={item.id}>
                <span>{item.qtd}× {item.album}</span>
                <span>{formatarPreco(item.preco * item.qtd)}</span>
              </li>
            ))}
          </ul>
          <div className="checkout__summary-total">
            <span>Total</span>
            <strong>{formatarPreco(total)}</strong>
          </div>
        </aside>
      </div>
    </main>
  );
}
