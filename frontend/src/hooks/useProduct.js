import { useEffect, useState } from 'react';

export function useProduct(id) {
  const [result, setResult] = useState({ id: null, produto: null, status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    const done = (produto, status) => !cancelled && setResult({ id, produto, status });

    fetch(`/api/products/${encodeURIComponent(id)}`)
      .then(async (res) => {
        if (res.status === 404 || res.status === 400) return done(null, 'notfound');
        if (!res.ok) throw new Error(`Falha ao carregar produto: ${res.status}`);
        done(await res.json(), 'ready');
      })
      .catch((err) => {
        console.error(err);
        done(null, 'error');
      });

    return () => {
      cancelled = true;
    };
  }, [id]);

  // Enquanto o resultado for de outro id, ainda está carregando.
  return result.id === id ? result : { produto: null, status: 'loading' };
}
