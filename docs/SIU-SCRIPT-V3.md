# SIU Script — versão 6.0.0

## Formato de vídeo

O formato é selecionado na interface, sem alterar o roteiro:

- `9:16`: 1080 × 1920, orientação vertical.
- `16:9`: 1920 × 1080, orientação horizontal.

As posições do Position Lab e as coordenadas normalizadas de cena são reaproveitadas nos dois formatos. Coordenadas manuais em `POS` são expressas em pixels do formato ativo.

## Modos de roteiro

O SIU Script mantém o modo sequencial clássico e adiciona o modo de cenas simultâneas. O modo de cenas é ativado pela primeira instrução `CENA.MOSTRAR`, que deve aparecer antes do primeiro evento com duração. Depois disso, os personagens permanecem visíveis até receberem `CENA.OCULTAR`; falas e pausas não removem os outros personagens. O campo estelar tem 560 estrelas distribuídas por todo o quadro, inclusive atrás dos personagens no centro.

## Cena simultânea

### Mostrar um personagem

```javascript
CENA.MOSTRAR: "Terra", ["Esc"];
CENA.MOSTRAR: "Marte", ["Dir"];
CENA.MOSTRAR: "Júpiter", ["Esc"];
```

- `"Esc"`: o personagem entra pela esquerda.
- `"Dir"`: o personagem entra pela direita.
- A entrada dura 0,7 segundo e termina na posição definida por `POS`.
- A entrada é animada sem remover os personagens que já estão visíveis.
- A posição e o tamanho podem ser ajustados depois de `CENA.MOSTRAR`; esses ajustes também atualizam o destino da entrada em andamento.

### Ocultar um personagem

```javascript
CENA.OCULTAR: "replacement", ["Esc"], "Marte";
CENA.OCULTAR: "replacement", ["Dir"], "Júpiter";
```

- `"Esc"`: o personagem sai pela esquerda.
- `"Dir"`: o personagem sai pela direita.
- A saída dura 0,7 segundo.
- Os demais personagens permanecem na cena.

O nome do personagem é obrigatório e precisa estar visível.

## Escalas-base dos planetas

As escalas individuais são aplicadas automaticamente pelo manifesto, usando a Terra como referência 1.0. O comando `WHT` continua disponível para multiplicar o tamanho de um personagem em uma cena específica.

| Astro | Escala-base relativa à Terra |
|---|---:|
| Mercúrio | 0.384615 |
| Vênus | 1.0 |
| Terra | 1.0 |
| Marte | 0.5 |
| Lua | 0.25 |
| Júpiter | 2.5 |
| Saturno | 2.3 |
| Urano | 1.5 |
| Netuno | 1.5 |
| Plutão | 0.178571 |

## Camadas visuais — LAY

```javascript
MERCURIO.LAY: 1;
VENUS.LAY: 2;
TERRA.LAY: 3;
MARTE.LAY: 4;
JUPITER.LAY: 5;
SATURNO.LAY: 6;
URANO.LAY: 7;
NETUNO.LAY: 8;
PLUTAO.LAY: 9;
```

`LAY` define a profundidade visual do personagem em cenas simultâneas. O valor precisa ser um número inteiro entre 1 e 999; valores maiores são desenhados à frente dos menores. Personagens com a mesma camada preservam a ordem em que foram adicionados à cena. Sem `LAY`, o personagem usa a camada padrão 0, atrás das camadas numeradas.

A camada pode ser declarada antes ou depois de `CENA.MOSTRAR`. Alterar a camada não acrescenta duração à timeline.

## Posição — POS

```javascript
TERRA.POS: 1;
MARTE.POS: 3;
JUPITER.POS: 6;
TERRA.POS: 10, [300, 900];
```

Os presets posicionam o centro do personagem no canvas 1080×1920:

| Valor | Posição |
|---|---|
| 1 | Centro |
| 2 | Esquerda |
| 3 | Direita |
| 4 | Cima |
| 5 | Baixo |
| 6 | Cima à direita |
| 7 | Cima à esquerda |
| 8 | Baixo à direita |
| 9 | Baixo à esquerda |
| 10 | Coordenadas manuais X/Y |

As coordenadas manuais são pixels medidos a partir do canto superior esquerdo do canvas. Também é aceita a forma direta `TERRA.POS: [300, 900];`. X precisa estar entre 0 e 1080; Y, entre 0 e 1920. A posição define o centro do personagem.

## Tamanho — WHT

```javascript
TERRA.WHT: 1.0;
MARTE.WHT: 0.75;
JUPITER.WHT: 1.5;
```

`WHT` é um multiplicador do tamanho-base do personagem. `1.0` mantém o tamanho normal; `0.5` usa metade do tamanho; `2.0` dobra o tamanho. O intervalo aceito é de 0.1 a 4.0.

## Zoom de câmera — ZOOM

```javascript
TERRA.ZOOM: "+", 2, 1.5;
MARTE.ZOOM: "-", 3, 1.0, [300, 900];
```

A sintaxe é:

`PERSONAGEM.ZOOM: "+" ou "-", tempo, velocidade, [X, Y opcional];`

- `"+"`: zoom positivo, aproxima a câmera.
- `"-"`: zoom negativo, afasta a câmera.
- `tempo`: duração da animação em segundos.
- `velocidade`: taxa de zoom. O valor 1.0 representa 10% de variação de escala por segundo; 2.0 representa 20% por segundo.
- `[X, Y]`: ponto focal opcional em pixels do canvas. Sem ele, o zoom usa a posição atual do personagem que recebeu o comando.

O movimento é suavizado durante o tempo informado e o nível de zoom alcançado permanece ativo nos eventos seguintes. Um zoom no sentido oposto reduz o nível acumulado. A escala global da câmera fica limitada entre 0.25× e 4×.

## Expressões, fala e pausa

- `PERSONAGEM.EXPRESSAO: "nome";` — define a expressão persistente.
- `PERSONAGEM.DIRECIONAMENTO: "esquerdo";` — move as pupilas para acompanhar o lado esquerdo, sem espelhar o rosto.
- `PERSONAGEM.DIRECIONAMENTO: "nulo";` — centraliza o olhar.
- `PERSONAGEM.DIRECIONAMENTO: "direito";` — move as pupilas para acompanhar o lado direito, sem espelhar o rosto.
- `PERSONAGEM.DIRECIONAMENTO: "Marte";` — calcula a direção do olhar em relação à posição de Marte; também aceita qualquer outro personagem cadastrado. Os nomes são resolvidos no momento da análise do roteiro.
- `PERSONAGEM.FALA: "Texto" @2.5;` — cria uma fala; duração é opcional.
- `PERSONAGEM.PAUSA: 1.2;` — cria uma pausa com duração obrigatória.

Toda fala exige um direcionamento imediatamente anterior. O direcionamento é consumido pela fala; ele não é herdado pela próxima fala. A expressão permanece ativa até ser alterada. Os rostos são gerados por módulos JavaScript independentes em SVG vetorial e compostos no Canvas, mantendo a prévia e a exportação MP4 alinhadas. As pupilas incluem brilhos duplos e acompanham o direcionamento. Durante a fala, a boca pode mostrar dentes e língua; os módulos podem desativar esses detalhes individualmente. Cílios são configurados por personagem no manifesto, ativos para Vênus, Terra e Lua. Não há nariz no modelo facial.

### Expressão universal — dormindo

```javascript
URANO.EXPRESSAO: "dormindo";
URANO.PAUSA: 3;
```

`dormindo` está disponível para todos os personagens com rosto. A expressão reproduz uma sequência universal de cinco quadros PNG em loop, com duração de 0,2 segundo por quadro. A animação continua durante falas e pausas.

## Fundo

- `BKG.STARS: true;` — ativa o campo estrelado.
- `BKG.STARS: false;` — oculta as estrelas e mantém o fundo preto.

O estado inicial é estrelado e permanece ativo até ser alterado.

## Modo sequencial clássico e TRANSITION

Roteiros que não usam `CENA.MOSTRAR` continuam usando o fluxo sequencial original.

### Suave — crossfade

```javascript
TRANSITION: "suave";
```

Crossfade reservado para momentos especiais. Também pode ser usado entre expressões diferentes do mesmo personagem.

### Replacement — troca direta clássica

```javascript
TRANSITION: "replacement", ["Dir"];
TRANSITION: "replacement", ["Esc"];
```

- `"Dir"`: personagem anterior sai pela direita; próximo entra pela esquerda.
- `"Esc"`: personagem anterior sai pela esquerda; próximo entra pela direita.
- Duração de até 0,7 segundo.

### Rolling — percurso entre astros

```javascript
TRANSITION: "rolling", ["marte", "urano"];
```

Percorre a ordem oficial dos astros entre o personagem anterior e o próximo, inserindo os intermediários como eventos silenciosos. Cada etapa dura 0,28 segundo.

As instruções `TRANSITION` pertencem ao modo sequencial e não são usadas no modo de cenas simultâneas.

## Regras gerais

- O modo de cenas começa com `CENA.MOSTRAR` antes do primeiro evento com duração.
- Um personagem precisa estar visível para falar, pausar ou receber zoom.
- `POS` e `WHT` podem ser definidos depois de ativar o modo de cenas, inclusive antes de mostrar o personagem.
- `LAY` pode ser definido antes ou depois de mostrar o personagem; camadas maiores são desenhadas à frente.
- Mostrar e alterar posição/tamanho não acrescentam duração à timeline.
- Ocultar e aplicar zoom acrescentam eventos temporizados à timeline.
- Personagens visíveis permanecem na cena durante as falas e pausas dos demais.
- O modo sequencial antigo continua válido sem alterações quando `CENA.MOSTRAR` não é usado.
