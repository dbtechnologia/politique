# Globo de Crises

Globo 3D com crises, conflitos e atores armados do mundo, com fontes. Página estática, sem bibliotecas externas.

## Rodar

```sh
python3 -m http.server 8000
```

Abra `http://localhost:8000`. Fora do artifact, a página lê só os arquivos JSON; o banco e a coleta pelo botão ↻ ficam desligados.

## Arquivos

- `index.html`: interface, painel, busca e fichas.
- `motor.js`: motor WebGL2 do globo, com os modos Leve e Cinema.
- `crises.json`, `entidades.json`, `paises.json`: dados.
- `dados/`: fronteiras e mapas já processados para o motor.
- `img/`, `countries-110m.json`: imagens e fronteiras originais, usadas para gerar `dados/`.
- `ferramentas/dados.js`: valida, aplica novidades, monta a fila de revisão e a lista de monitoramento.
- `ferramentas/testar.js`: teste da página no Chrome.
- `ferramentas/medir.js`: mede quadros por segundo em cada modo.
- `ferramentas/assar.js`, `ferramentas/assar.py`: geram os arquivos de `dados/`.

As regras de atualização estão em [REGRAS-DE-ATUALIZACAO.md](REGRAS-DE-ATUALIZACAO.md).
