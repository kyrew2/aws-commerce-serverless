import { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import { createCartStore, getCartId } from '../api/cartStore';

const StoreContext = createContext(null);

function readStorage(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function StoreProvider({ children }) {
  const [cartStore] = useState(() => createCartStore({ cartId: getCartId() }));
  const { itens: cart, status: cartStatus, erro: cartErro } = useSyncExternalStore(
    cartStore.subscribe,
    cartStore.getState,
  );
  const [wishlist, setWishlist] = useState(() => readStorage('silent-musics:wishlist'));

  useEffect(() => {
    cartStore.load();
  }, [cartStore]);

  useEffect(() => {
    localStorage.setItem('silent-musics:wishlist', JSON.stringify(wishlist));
  }, [wishlist]);

  function toggleWishlist(produto) {
    setWishlist((prev) => {
      const existe = prev.some((item) => item.id === produto.id);
      if (existe) return prev.filter((item) => item.id !== produto.id);
      return [...prev, produto];
    });
  }

  function isWishlisted(id) {
    return wishlist.some((item) => item.id === id);
  }

  const value = {
    cart,
    cartStatus,
    cartErro,
    addToCart: cartStore.add,
    removeFromCart: cartStore.remove,
    updateQtd: cartStore.setQtd,
    clearCart: cartStore.clear,
    wishlist,
    toggleWishlist,
    isWishlisted,
  };

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore precisa estar dentro de <StoreProvider>');
  return ctx;
}
