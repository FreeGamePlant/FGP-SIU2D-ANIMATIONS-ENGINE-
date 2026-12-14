# FGP SIU2D Animations Engine

Engine web para transformar roteiros SIU2D em uma sequência de animações de planetinhas e exportar o resultado em vídeo vertical.

**Versão estável:** 1.0.0  
**Tecnologias:** HTML, CSS e JavaScript puro. Sem dependências externas.

## O que já existe

- Editor de roteiro com a linguagem SIU Script.
- Parser com validação de personagens, comandos e expressões.
- Expressões persistentes por personagem.
- Duração automática estimada para falas.
- Duração manual para falas e pausas, incluindo números decimais.
- Timeline com os segmentos organizados em ordem.
- Prévia em proporção 9:16.
- Carregamento automático de animações MP4 (com fallback para WebM).
- Exportação WebM em formato Short 9:16 (1080 × 1920), 30 FPS, sem áudio.
- Nome do personagem automaticamente desenhado no topo da imagem e incluído no vídeo exportado.

## Como executar

1. Abra o arquivo index.html em um navegador moderno (Chrome ou Edge recomendado).
2. Escreva o roteiro no editor.
3. Clique em **Analisar roteiro**.
4. Clique em **Reproduzir** para conferir a animação.
5. Clique em **Exportar SIU2D Animation** para gerar o arquivo WebM.
6. Faça a dublagem e os ajustes finais no editor de vídeo de sua preferência.

Também é possível hospedar o repositório no GitHub Pages.

## SIU Script

Cada comando deve ficar em uma linha. Os nomes dos personagens não diferenciam maiúsculas de minúsculas e podem ser escritos com ou sem acentos.

### Expressão

A expressão escolhida permanece ativa para aquele personagem até ser alterada.

~~~js
TERRA.EXPRESSAO: "assustada";
LUA.EXPRESSAO: "braba";
MERCURIO.EXPRESSAO: "oculos-escuros";
~~~

### Fala

A duração é estimada automaticamente pelo número de palavras e pela pontuação. Para definir a duração manualmente, acrescente @ seguido dos segundos.

~~~js
TERRA.FALA: "Gente, vocês estão malucos!";
TERRA.FALA: "Isso precisa parar agora!" @2.5;
~~~

### Pausa

O número representa a duração em segundos. A engine usa a animação pausa da expressão que estiver ativa naquele personagem.

~~~js
TERRA.PAUSA: 2;
TERRA.PAUSA: 1.5;
~~~

### Forma alternativa com parênteses

~~~js
TERRA.FALA("Essa é uma fala!", "assustada", 2.5);
TERRA.FALA("Duração automática com a expressão atual.");
TERRA.PAUSA(1.5);
TERRA.PAUSA("assustada", 2);
~~~

### Observações

- A estimativa inicial de fala usa aproximadamente 2,7 palavras por segundo, com um pequeno acréscimo para pontuação.
- A duração manual é recomendada quando você já sabe quanto tempo a fala dublada terá.
- Um clipe de fala ou pausa é repetido em loop até completar o tempo do segmento. Se o tempo terminar no meio de uma repetição, a reprodução é cortada naquele ponto.
- A linguagem aceita comentários iniciados por //.
- A engine não gera nem adiciona dublagem. O arquivo exportado é somente animação.

## Biblioteca de vídeos

Cada expressão precisa de dois clipes:

- fala.mp4 — animação do personagem falando (também aceita fala.webm).
- pausa.mp4 — animação do personagem em silêncio (também aceita pausa.webm).

Estrutura:

~~~text
assets/
└── characters/
    └── terra/
        ├── normal/
        │   ├── fala.mp4
        │   └── pausa.mp4
        └── assustada/
            ├── fala.mp4
            └── pausa.mp4
~~~

A engine procura primeiro .mp4 e depois .webm. Use o mesmo nome de arquivo dentro de cada pasta de expressão. Os vídeos 9:16 ocupam todo o quadro vertical; outros formatos são ajustados sem distorção. A biblioteca agora contém os 36 clipes previstos para 18 expressões. Cada expressão cadastrada possui `fala.mp4` e `pausa.mp4`.

### Recomendações para os clipes

- Para transparência (canal alfa), use WebM compatível com alpha. Como a engine prioriza MP4, não mantenha um MP4 na mesma pasta se quiser que o WebM transparente seja selecionado.
- Mantenha o personagem centralizado e com tamanho consistente entre fala e pausa.
- Use o mesmo enquadramento e a mesma posição em todas as expressões.
- Os clipes devem ser curtos e funcionar bem em loop.
- A engine não utiliza o áudio que eventualmente exista no arquivo de vídeo.

## Personagens e expressões cadastradas

| Personagem | Pasta | Expressões |
|---|---|---|
| Terra | terra | normal, assustada |
| Júpiter | jupiter | normal |
| Saturno | saturno | normal |
| Marte | marte | normal |
| Lua | lua | normal, braba |
| Sol | sol | normal, brabo |
| Vênus | venus | normal, irritada |
| Mercúrio | mercurio | normal, interessado, oculos-escuros |
| Urano | urano | normal |
| Plutão | plutao | normal, contente |
| Ceres | ceres | normal |

## Limitações conhecidas da versão 1.0.0

- A primeira versão renderiza um personagem por segmento e identifica esse personagem com uma legenda superior persistente durante o segmento.
- O posicionamento dos personagens ainda é central e fixo.
- A duração automática é uma estimativa; não substitui o ajuste baseado na dublagem.
- A exportação utiliza MediaRecorder e gera WebM. MP4 poderá ser adicionado em uma etapa futura.
- A biblioteca de vídeos foi organizada nas pastas de personagem/expressão; as 18 expressões cadastradas possuem os pares `fala.mp4` e `pausa.mp4`.


## Fluxo de atualização da biblioteca

A pasta `atualizations/` funciona como área de entrada para novos clipes MP4. Coloque ali os arquivos recebidos e organize-os nas pastas de `assets/characters/<personagem>/<expressao>/`, usando sempre os nomes `fala.mp4` e `pausa.mp4`. A expressão deve corresponder exatamente às cadastradas na engine. Preserve os arquivos antigos até confirmar que os novos clipes estão funcionando.

Free Game Plant 2022-2027, todos os direitos reservados.
