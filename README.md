# FGP SIU2D Animations Engine — v6.0.0

A engine compõe animações 2D em Canvas usando bases tradicionais de personagens e rostos vetoriais SVG gerados por módulos JavaScript independentes. O SIU Script oferece dois fluxos: cenas simultâneas com vários personagens e o modo sequencial clássico. A exportação final permanece em MP4 H.264.

## Estrutura

- `index.html`, `index.css`: interface.
- `js/app.js`: parser SIU Script, timeline, composição, calibração e exportação.
- `assets/manifest.json`: catálogo de personagens, bases, estilos faciais e módulos de expressão.
- `assets/characters/<id>/`: imagens-base dos personagens (preservadas como PNG/JPG/SVG).
- `assets/expressions/shared/` e `assets/expressions/characters/`: módulos JavaScript independentes que descrevem cada expressão em SVG vetorial.
- `js/faces/core.js`: renderizador SVG compartilhado; cada pasta de expressão possui seu próprio `face.js`.
- `assets/legacy-video/`: biblioteca MP4 antiga preservada como arquivo histórico.

## Formatos e escala visual

A composição oferece 9:16 (1080 × 1920) e 16:9 (1920 × 1080), selecionáveis na área de prévia. O formato é aplicado ao Canvas, à timeline, às legendas e à exportação MP4. Rostos e bases dos personagens usam uma redução global de 10%, preservando as proporções e as calibrações individuais.

## Executar

Use o GitHub Pages ou um servidor HTTP local. Como a engine carrega `assets/manifest.json` com fetch, abrir diretamente por `file://` pode ser bloqueado pelo navegador.

## SIU Script 4.2

### Fundo espacial — v4.5.0

O cenário combina um gradiente azul-escuro/roxo animado com nebulosas discretas e um campo estelar contínuo. Asteroides de contorno escuro e preenchimento cinza atravessam o fundo em trajetórias retas, com velocidades e rotações variadas. A composição é determinística para manter a prévia e o MP4 consistentes.

- `BKG.STARS: true|false;` controla a visibilidade do campo de estrelas.
- `BKG.ASTEROIDS: true|false;` controla os asteroides. Eles ficam ativos por padrão e podem ser desligados em cenas que exigem um vazio espacial sem rochas.
- O gradiente animado permanece ativo mesmo quando estrelas ou asteroides são desligados.

### Camadas visuais

```javascript
MERCURIO.LAY: 1;
VENUS.LAY: 2;
TERRA.LAY: 3;
```

Camadas maiores são desenhadas à frente das menores. O comando aceita inteiros de 1 a 999 e pode ser declarado antes ou depois de `CENA.MOSTRAR`.

### Cena com vários personagens

```javascript
CENA.MOSTRAR: "Terra", ["Esc"];
TERRA.POS: 7;
TERRA.WHT: 1.0;

CENA.MOSTRAR: "Marte", ["Dir"];
MARTE.POS: 3;
MARTE.WHT: 0.75;

TERRA.DIRECIONAMENTO: "direito";
TERRA.FALA: "Marte, você está me ouvindo?" @2.5;

MARTE.DIRECIONAMENTO: "esquerdo";
MARTE.FALA: "Estou ouvindo." @1.5;

CENA.OCULTAR: "replacement", ["Esc"], "Marte";
TERRA.ZOOM: "+", 2, 1.5, [300, 900];
```

- `CENA.MOSTRAR: "Personagem", ["Esc"|"Dir"];` anima a entrada pela esquerda ou direita até a posição final, sem remover os personagens que já estão visíveis (0,7 s).
- `CENA.OCULTAR` anima a saída pela esquerda (`Esc`) ou direita (`Dir`), com 0,7 s.
- `POS` define um dos nove presets ou coordenadas em pixels no canvas 1080×1920.
- `WHT` define o tamanho relativo adicional: 1.0 mantém a escala-base do astro, 0.5 reduz pela metade e 2.0 dobra. Cada planeta também possui uma escala-base individual definida no manifesto.
- `LAY` define a ordem visual: valores maiores ficam à frente; sem declaração, a camada padrão é 0.
- `ZOOM` recebe direção (+ aproxima, - afasta), duração, velocidade e ponto focal opcional. Velocidade 1.0 equivale a 10% de variação de escala por segundo.
- Personagens continuam visíveis até serem ocultados. Falas e pausas de outros personagens não os removem.

O modo sequencial clássico com `TRANSITION` continua disponível para scripts que não usam `CENA.MOSTRAR`. Consulte `docs/SIU-SCRIPT-V3.md` para a referência completa.

## Rostos vetoriais e expressões

O manifesto liga cada expressão a um módulo `face.js`. O núcleo `js/faces/core.js` cria o SVG; cada módulo define olhos, sobrancelhas e boca. As pupilas possuem brilho duplo e acompanham o olhar; durante a fala, a boca pode exibir dentes e língua. Cílios são ativados individualmente no estilo facial de Vênus, Terra e Lua. A engine prepara variantes de fala/pausa e de olhar para esquerda, centro e direita, e compõe essas variantes no Canvas para manter a prévia e a exportação MP4 alinhadas.
- Terra/Vênus: expressão normal.
- Marte/Mercúrio: expressão normal.
- Júpiter/Urano: expressão normal, com arquivos de fala próprios e pausa compartilhada.
- Saturno: interessado como expressão normal.
- Mercúrio: interessado e óculos escuros.
- Assustado, interessado e irritado: biblioteca compartilhada.

As bases de Netuno, Ceres, Fobos e Deimos estão cadastradas; expressões universais podem ser usadas quando apropriado. A expressão universal `dormindo` usa pálpebras fechadas e mantém a animação da boca durante a fala. A direção movimenta as pupilas; o rosto inteiro não é espelhado.

## Position Lab

Ajustes são armazenados no navegador por personagem e expressão. Use **Exportar mapa JSON** para salvar as coordenadas e reutilizá-las em outro navegador ou incorporá-las ao manifesto. As coordenadas de rosto são relativas ao quadrado da base, não ao canvas inteiro.

## Exportação

A engine desenha a composição no Canvas a 30 FPS, captura um WebM temporário e converte para MP4 H.264 com Mediabunny. O arquivo final tem a duração verificada antes do download. Não há áudio: adicione a dublagem no editor de vídeo.

## Observações

- O catálogo é carregado de `assets/manifest.json`.
- As imagens necessárias são carregadas sob demanda.
- O fundo usa um gradiente espacial azul-marinho e roxo com nebulosas suaves em movimento lento, sincronizadas ao tempo da animação.
- O campo estelar contém 560 estrelas distribuídas por todo o quadro, inclusive no centro.
- Um campo determinístico de 18 asteroides cartoon cinza percorre o fundo em trajetórias retas de diferentes direções e velocidades. Cada um possui rotação independente, incluindo rochas que não giram.
- Estrelas e asteroides são renderizados atrás dos personagens. O movimento do fundo acompanha reprodução, prévia, busca na timeline e exportação.
- O Position Lab permite ajustar posição, escala e orientação do olhar independentemente por expressão.
- Os vídeos anteriores continuam preservados em `assets/legacy-video/`.
- A timeline suporta múltiplos personagens simultâneos, saídas animadas e zoom de câmera.

## Timeline de vídeo

A timeline permite selecionar qualquer instante com um controle deslizante contínuo. A prévia, o evento ativo e os indicadores de tempo acompanham a posição selecionada; a reprodução pode continuar a partir desse ponto. Os eventos individuais também permanecem selecionáveis.
