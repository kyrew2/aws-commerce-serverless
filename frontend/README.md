# Silent Musics

Loja de discos de vinil e CD - metal, rock, punk e emo. Projeto do Desafio
"Minha Loja no Ar", Bootcamp AI/R.

## Funcionalidades

- Vitrine com busca (artista/album) e filtro por genero e formato
- Ordenacao por preco, ano ou nome
- Favoritos (coracao no card), persistido em localStorage
- Carrinho com quantidade, remocao e total, salvo no back-end (API + DynamoDB)
- Checkout ficticio: ao finalizar a compra, o usuario e levado para
  a pagina /checkout, preenche um formulario de endereco, e recebe
  a confirmacao (nenhum pagamento real e processado)

## Estrutura

```
src/
  api/cartStore.js       <- carrinho salvo na API (/api/cart/{cartId})
  hooks/                 <- useProducts e useProduct (/api/products)
  context/StoreContext.jsx <- estado de carrinho (API) e favoritos (localStorage)
  components/            <- Header, SearchBar, ProductCard, CartPanel, WishlistPanel, Drawer
  pages/
    Home.jsx             <- vitrine + busca/filtro/ordenacao (rota "/")
    ProductPage.jsx      <- detalhe do disco (rota "/produto/:id")
    Checkout.jsx         <- endereco + confirmacao (rota "/checkout")
    ComoFiz.jsx          <- pagina do video (rota "/como-fiz")
```

O catalogo fica no DynamoDB; a carga inicial esta em `backend/seed/products.json`.
