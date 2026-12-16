# FGP SIU2D Animations Engine — v3.9.0

A engine agora compõe personagens com imagens em camadas: base JPG + expressão PNG transparente. O Canvas é animado em JavaScript e o resultado final continua sendo exportado como MP4 H.264.

## Estrutura

- \`index.html\`, \`index.css\`: interface.
- \`js/app.js\`: parser SIU Script, carregamento, timeline, composição, calibração e exportação.
- \`assets/manifest.json\`: catálogo de personagens, bases e expressões.
- \`assets/characters/<id>/base.jpg\`: imagem-base sem rosto.
- \`assets/expressions/\`: expressões PNG com transparência.
- \`assets/legacy-video/\`: biblioteca MP4 antiga preservada como arquivo histórico.

## Executar

Use o GitHub Pages ou um servidor HTTP local. Como a engine carrega \`assets/manifest.json\` com fetch, abrir diretamente por \`file://\` pode ser bloqueado pelo navegador.

## SIU Script

\`\`\`js
TERRA.EXPRESSAO: "normal";
TERRA.FALA: "Olá, Sistema Solar!" @2.5;
TERRA.PAUSA: 1.2;
TERRA.OLHAR: "esquerda";
\`\`\`

- \`EXPRESSAO\` permanece ativa até outra expressão ser selecionada.
- \`FALA\` alterna entre o PNG de boca aberta e o PNG de boca fechada durante o evento.
- \`PAUSA\` mantém a versão de boca fechada.
- \`OLHAR\` aceita \`esquerda\` ou \`direita\` e espelha somente a camada do rosto.
- Falas e pausas continuam organizadas sequencialmente na timeline nesta primeira etapa da arquitetura por imagens.

## Expressões e arquivos

O manifesto liga os rostos compartilhados:
- Terra/Vênus: expressão normal.
- Marte/Mercúrio: expressão normal.
- Júpiter/Urano: expressão normal, com arquivos de fala próprios e pausa compartilhada.
- Saturno: interessado como expressão normal.
- Mercúrio: interessado e óculos escuros.
- Assustado, interessado e irritado: biblioteca compartilhada.

As bases de Netuno, Ceres, Fobos e Deimos estão cadastradas, mas ainda não receberam rostos naturais próprios; até lá, o modo normal mostra somente a base e expressões universais podem ser usadas quando apropriado.

## Position Lab

Ajustes são armazenados no navegador por personagem e expressão. Use **Exportar mapa JSON** para salvar as coordenadas e reutilizá-las em outro navegador ou incorporá-las ao manifesto. As coordenadas X/Y são relativas ao quadrado da base, não ao canvas inteiro.

## Exportação

A engine desenha a composição no Canvas com \`requestAnimationFrame\`, captura o Canvas a 30 FPS, grava um WebM temporário e converte para MP4 H.264 com Mediabunny. O arquivo final tem duração verificada antes do download. Não há áudio: adicione a dublagem no editor de vídeo.

## Observações

- O catálogo é carregado de \`assets/manifest.json\`.
- O Position Lab permite ajustar rosto e orientação independentemente por expressão.
- Os vídeos anteriores não foram apagados; estão preservados em \`assets/legacy-video/\`.
- A timeline ainda é sequencial; cenas simultâneas com múltiplos personagens serão uma evolução posterior.


## Orientação facial por personagem

O manifesto aceita a propriedade opcional `faceRotation`, em graus, para girar somente a camada facial sem alterar a imagem-base. Urano usa `90` graus para permanecer visualmente deitado em todas as expressões, inclusive as compartilhadas. O Position Lab também exibe essa rotação.


## v3.4 — carregamento resiliente de imagens

As imagens são carregadas sob demanda: a análise prepara somente os arquivos usados no roteiro, com até quatro requisições simultâneas e tempo máximo de 12 segundos por imagem. Falhas geram avisos e placeholders em vez de deixar a inicialização aguardando indefinidamente. A última prévia válida é preservada quando um novo roteiro contém erros.


## v3.5.0 — Ceres e transições

O rosto de Ceres foi recalibrado para X 55,5%, Y 50% e escala 9%, em todas as expressões faciais. Uma migração local de execução única aplica a correção sem apagar as calibrações de outros personagens.

As etapas automáticas de replacement agora duram 0,28 segundo, com ease-out cúbica para uma entrada rápida e uma chegada visual suave.


## v3.5.1 — correção de calibração facial

A escala do rosto de Ceres foi restaurada para 24%. A migração local atualiza exclusivamente o registro de Ceres, sem sobrescrever as calibrações salvas de Fobos, Deimos ou dos demais personagens.


## v3.5.2 — restauração dos rostos

Rostos restaurados com as calibrações de Ceres (24%), Fobos (17%) e Deimos (16%). A migração atualiza somente a posição normal desses três personagens, preservando todas as demais configurações.


## v3.6.0 — rostos e limite de personagens em transição

Coordenadas normais oficiais restauradas para Ceres, Fobos e Deimos. A engine usa o rosto normal como fallback e não esconde a face se apenas um quadro de boca estiver disponível. Durante replacement, no máximo dois personagens são desenhados ao mesmo tempo.



## v3.8.0 — movimento orbital e parallax estelar

- Os planetas agora flutuam lentamente em X e Y, com frequências e fases próprias por personagem.
- A flutuação continua durante falas e pausas e é calculada no tempo da animação, portanto também aparece na renderização exportada.
- As estrelas permanecem nos cantos e são desenhadas por cima dos personagens enquanto as bases ainda forem JPG opacos.
- Durante transições, o campo estelar acompanha o deslocamento com parallax mais sutil e acumulado, reforçando a sensação de profundidade.
- A flutuação orbital mantém amplitude aproximada de até 56 px na horizontal e 48 px na vertical, mas agora completa ciclos mais rápidos: cerca de 3,1 s no eixo horizontal e 2,7 s no vertical, com ondas secundárias e inclinação sutil.
- O movimento usa deslocamentos de Canvas e não altera as coordenadas de calibração do Position Lab.

## Transições SIU Script v3.7.0

- `TRANSITION: "suave";` — crossfade especial.
- `TRANSITION: "replacement", ["Dir"];` ou `["Esc"]` — troca direta clássica, sem astros intermediários.
- `TRANSITION: "rolling", ["marte", "urano"];` — percorre os astros intermediários na ordem oficial.

O Replacement clássico usa até 0,7 s; cada etapa de Rolling usa 0,28 s.


## v3.8.7 — organização da biblioteca

- As imagens-base dos personagens ficam em `assets/characters/<id>/`.
- As expressões faciais ficam em `assets/expressions/characters/<id>/`.
- Sagittárius A* possui as expressões `inicio` e `depois`; cada estado pode selecionar sua própria imagem-base e seus quadros de fala/pausa.
- Próxima Centauri possui expressão normal própria.
- Os personagens novos também estão disponíveis para o SIU Script e para as transições rolling.


## v3.9.0 — Narrative e Sol anã branca

- `NARRATIVE.NARRATIVE: 3.5;` cria um evento sem personagem: apenas o fundo estrelado, sem nome ou legenda de personagem. A duração é informada em segundos; também aceita a forma `NARRATIVE.NARRATIVE: [3.5];`.
- `TRANSITION: "suave";` antes de um evento Narrative faz o personagem anterior desaparecer em crossfade até restar somente o fundo estrelado.
- Narrative pode ser usado em pausas visuais e trechos de narração, mantendo a duração e a posição na timeline e na exportação MP4.
- A versão Sol (Anã Branca) foi adicionada como personagem independente, reutilizando as expressões faciais do Sol e uma base corporal própria em `assets/characters/sol-ana-branca/base.jpg`.

- `TRANSITION: "suave";` também pode ser usado entre duas expressões diferentes do mesmo personagem (por exemplo, Sagittárius A* `inicio` → `depois`), para fazer crossfade entre imagens-base distintas. Continua inválido antes de uma pausa ou evento sem mudança visual.
