# FGP SIU2D Animations Engine — v4.2.0

A engine compõe animações 2D em Canvas a partir de bases PNG transparentes e expressões faciais independentes. O SIU Script oferece dois fluxos: cenas simultâneas com vários personagens e o modo sequencial clássico. A exportação final permanece em MP4 H.264.

## Estrutura

- `index.html`, `index.css`: interface.
- `js/app.js`: parser SIU Script, timeline, composição, calibração e exportação.
- `assets/manifest.json`: catálogo de personagens, bases e expressões.
- `assets/characters/<id>/`: imagens-base dos personagens.
- `assets/expressions/shared/dormindo/`: sequência universal de cinco quadros PNG da expressão dormindo.
- `assets/expressions/`: demais expressões PNG transparentes.
- `assets/legacy-video/`: biblioteca MP4 antiga preservada como arquivo histórico.

## Executar

Use o GitHub Pages ou um servidor HTTP local. Como a engine carrega `assets/manifest.json` com fetch, abrir diretamente por `file://` pode ser bloqueado pelo navegador.

## SIU Script 4.2

### Camadas visuais

```javascript
MERCURIO.LAY: 1;
VENUS.LAY: 2;
TERRA.LAY: 3;
```

Camadas maiores são desenhadas à frente das menores. O comando aceita inteiros de 1 a 999 e pode ser declarado antes ou depois de `CENA.MOSTRAR`.

### Cena com vários personagens

```javascript
CENA.MOSTRAR: "Terra";
TERRA.POS: 7;
TERRA.WHT: 1.0;

CENA.MOSTRAR: "Marte";
MARTE.POS: 3;
MARTE.WHT: 0.75;

TERRA.DIRECIONAMENTO: "direito";
TERRA.FALA: "Marte, você está me ouvindo?" @2.5;

MARTE.DIRECIONAMENTO: "esquerdo";
MARTE.FALA: "Estou ouvindo." @1.5;

CENA.OCULTAR: "replacement", ["Esc"], "Marte";
TERRA.ZOOM: "+", 2, 1.5, [300, 900];
```

- `CENA.MOSTRAR` coloca um personagem na cena sem remover os que já estão visíveis.
- `CENA.OCULTAR` anima a saída pela esquerda (`Esc`) ou direita (`Dir`), com 0,7 s.
- `POS` define um dos nove presets ou coordenadas em pixels no canvas 1080×1920.
- `WHT` define o tamanho relativo: 1.0 normal, 0.5 metade e 2.0 dobro.
- `LAY` define a ordem visual: valores maiores ficam à frente; sem declaração, a camada padrão é 0.
- `ZOOM` recebe direção (+ aproxima, - afasta), duração, velocidade e ponto focal opcional. Velocidade 1.0 equivale a 10% de variação de escala por segundo.
- Personagens continuam visíveis até serem ocultados. Falas e pausas de outros personagens não os removem.

O modo sequencial clássico com `TRANSITION` continua disponível para scripts que não usam `CENA.MOSTRAR`. Consulte `docs/SIU-SCRIPT-V3.md` para a referência completa.

## Expressões e arquivos

O manifesto liga os rostos compartilhados:
- Terra/Vênus: expressão normal.
- Marte/Mercúrio: expressão normal.
- Júpiter/Urano: expressão normal, com arquivos de fala próprios e pausa compartilhada.
- Saturno: interessado como expressão normal.
- Mercúrio: interessado e óculos escuros.
- Assustado, interessado e irritado: biblioteca compartilhada.

As bases de Netuno, Ceres, Fobos e Deimos estão cadastradas; expressões universais podem ser usadas quando apropriado. A expressão universal `dormindo` anima cinco quadros em loop, com 0,2 s por quadro, e pode ser aplicada a todos os personagens com rosto.

## Position Lab

Ajustes são armazenados no navegador por personagem e expressão. Use **Exportar mapa JSON** para salvar as coordenadas e reutilizá-las em outro navegador ou incorporá-las ao manifesto. As coordenadas de rosto são relativas ao quadrado da base, não ao canvas inteiro.

## Exportação

A engine desenha a composição no Canvas a 30 FPS, captura um WebM temporário e converte para MP4 H.264 com Mediabunny. O arquivo final tem a duração verificada antes do download. Não há áudio: adicione a dublagem no editor de vídeo.

## Observações

- O catálogo é carregado de `assets/manifest.json`.
- As imagens necessárias são carregadas sob demanda.
- O Position Lab permite ajustar rosto e orientação independentemente por expressão.
- Os vídeos anteriores continuam preservados em `assets/legacy-video/`.
- A timeline suporta múltiplos personagens simultâneos, saídas animadas e zoom de câmera.
