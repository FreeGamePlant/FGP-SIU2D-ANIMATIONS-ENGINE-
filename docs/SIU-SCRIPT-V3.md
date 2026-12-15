# SIU Script — versão 3.6.0

## Comandos

- `PERSONAGEM.EXPRESSAO: "nome";` — define a expressão persistente.
- `PERSONAGEM.DIRECIONAMENTO: "esquerdo";` — direciona a face para a esquerda.
- `PERSONAGEM.DIRECIONAMENTO: "nulo";` — mantém a face frontal/central.
- `PERSONAGEM.DIRECIONAMENTO: "direito";` — direciona a face para a direita.
- `PERSONAGEM.FALA: "Texto" @2.5;` — cria uma fala; duração é opcional.
- `PERSONAGEM.PAUSA: 1.2;` — cria uma pausa com duração obrigatória.
- `TRANSITION: "suave";` — prepara um crossfade para o próximo personagem.
- `TRANSITION: "replacement"["personagem-anterior","próximo-personagem"];` — calcula automaticamente o percurso entre os dois personagens usando a ordem oficial dos astros.

## Ordem oficial dos astros

A engine usa esta sequência fixa para calcular os personagens intermediários e o sentido do movimento:

1. Sol
2. Mercúrio
3. Vênus
4. Terra
5. Lua
6. Deimos
7. Fobos
8. Marte
9. Ceres
10. Júpiter
11. Saturno
12. Urano
13. Netuno
14. Plutão

A ordem é independente da ordem dos personagens no arquivo `manifest.json`.

## Transição replacement automática

A transição é declarada antes do evento do personagem de destino. O primeiro nome precisa corresponder ao personagem do evento anterior; o segundo precisa corresponder ao personagem do próximo evento.

Exemplo:

```javascript
MARTE.DIRECIONAMENTO: "nulo";
MARTE.FALA: "Tenho uma notícia." @2;

TRANSITION: "replacement"["marte","urano"];

URANO.DIRECIONAMENTO: "direito";
URANO.FALA: "Eu ouvi meu nome?" @2;
```

Nesse exemplo, a engine insere automaticamente Ceres, Júpiter e Saturno entre Marte e Urano. Cada personagem intermediário aparece como um evento silencioso de passagem, com duração de 0,7 segundo, e é substituído pelo seguinte.

O sentido também é automático:
- Percorrendo a ordem de Sol até Plutão, o personagem anterior sai pela esquerda e o próximo entra pela direita.
- Percorrendo a ordem inversa, o personagem anterior sai pela direita e o próximo entra pela esquerda.

Não é mais necessário escrever `"Esc"` ou `"Dir"`.

## Regras gerais de transição

- Sempre que o próximo evento pertencer a um personagem diferente, declare uma transição antes dele.
- Use `"suave"` para crossfade simples.
- Use `"replacement"["origem","destino"]` para percorrer automaticamente a ordem oficial.
- Não use transição entre fala e pausa do mesmo personagem.
- Não use transição antes do primeiro personagem.
- Não deixe uma transição sem um evento seguinte de outro personagem.
- O personagem de origem informado deve ser o personagem do evento imediatamente anterior.
- O personagem de destino informado deve ser o personagem do próximo evento.

A transição replacement de cada etapa dura até 0,28 segundo (aproximadamente 8 quadros a 30 FPS) e ocorre dentro do tempo do evento, sem acrescentar duração extra à etapa. A curva ease-out cúbica inicia o movimento rapidamente e suaviza a chegada. Os eventos silenciosos intermediários acrescentam 0,28 segundo cada ao roteiro.

## Regra obrigatória de direcionamento

Toda instrução `FALA` precisa de uma instrução `DIRECIONAMENTO` válida antes dela. O direcionamento é consumido quando uma fala é processada; ele não é herdado por falas posteriores. Se estiver ausente ou inválido, a análise falha e a geração é bloqueada.

Os valores canônicos são exatamente:

| Valor | Resultado |
|---|---|
| `esquerdo` | A camada facial é espelhada para olhar à esquerda. |
| `nulo` | A camada facial fica na orientação central/frontal, sem espelhamento. |
| `direito` | A camada facial mantém a orientação padrão para a direita. |

## Histórico da versão 3.3

1. Definida a ordem oficial dos 14 astros.
2. Adicionada a sintaxe de replacement com personagem de origem e destino.
3. A engine insere automaticamente todos os personagens intermediários.
4. O sentido de entrada e saída é calculado pela posição de cada astro na ordem.
5. Removida a necessidade de informar manualmente `Esc` ou `Dir`.
6. Mantida a transição `suave` para crossfade.


## Histórico da versão 3.4 — carregamento resiliente de imagens

1. Removido o carregamento obrigatório de toda a biblioteca durante a inicialização.
2. A análise identifica os arquivos realmente utilizados pelo roteiro e carrega apenas esses recursos.
3. O carregamento é limitado a quatro imagens simultâneas para reduzir picos de requisições, especialmente em dispositivos móveis.
4. Cada imagem possui limite de 12 segundos; uma falha ou requisição pendurada é reportada sem bloquear a análise indefinidamente.
5. Imagens ausentes usam o fallback visual da composição, e a análise informa os nomes dos arquivos que falharam.
6. A análise é transacional: um roteiro novo só substitui a última prévia válida depois que a sintaxe é aprovada e os recursos são preparados.
7. Editar o roteiro durante o carregamento cancela a atualização pendente, evitando que uma análise antiga sobrescreva a mais recente.
8. Miniaturas da Asset Library usam carregamento tardio; o Position Lab prepara apenas os arquivos do personagem selecionado.


## Correção 3.4.1

Corrigida a expressão regular usada para interpretar sequências escapadas em strings SIU, incluindo aspas e barras invertidas. A validação de sintaxe do arquivo JavaScript foi executada após a correção.


## Histórico da versão 3.5.0 — calibração e transições

1. Recalibrado o rosto de Ceres para o centro visual do pequeno disco no arquivo-base, compensando as margens superiores da imagem: X 55,5%, Y 50%, escala 9%.
2. Aplicada a mesma calibração às expressões normal, assustado, interessado e irritado.
3. Adicionada migração local de Ceres executada uma única vez. Ela atualiza apenas as coordenadas de Ceres e preserva os ajustes salvos dos outros personagens.
4. Reduzida a duração de cada etapa de replacement de 0,7 s para 0,28 s.
5. Substituída a curva smoothstep por ease-out cúbica: o movimento começa com resposta mais direta e desacelera suavemente ao chegar ao centro.


## Correção 3.5.1 — rostos e persistência de calibração

1. Restaurada a escala facial de Ceres para 24%, mantendo o reposicionamento horizontal e vertical.
2. A migração de Ceres agora altera somente o registro de Ceres no armazenamento local; calibrações locais de Fobos, Deimos e todos os outros personagens são preservadas.
3. Confirmado no manifesto que Fobos e Deimos continuam com rosto ativo e usam a expressão compartilhada `jupiter-urano` como expressão normal.


## Correção 3.5.2 — restauração dos rostos

1. Restaurada a escala facial de Ceres para 24%, Fobos para 17% e Deimos para 16%.
2. Reaplicadas as posições normais de cada rosto, preservando o restante das calibrações locais.
3. A migração de execução única altera somente os registros normais de Ceres, Fobos e Deimos; não sobrescreve os demais personagens nem as outras expressões.


## v3.6.0 — rostos normais e limite de transição

- Aplicadas as coordenadas normais oficiais fornecidas para Ceres (X 52%, Y 53%, escala 24%), Fobos (X 52%, Y 54%, escala 17%) e Deimos (X 52%, Y 54%, escala 16%).
- A migração local v4 atualiza somente a posição normal desses três personagens e preserva as demais calibrações.
- A resolução de expressões usa o rosto normal como fallback quando uma expressão solicitada não está definida.
- Se um dos quadros de boca (fala/pausa) não carregar, a engine usa o outro quadro disponível em vez de ocultar o rosto.
- Limite rígido de dois personagens simultâneos durante replacement: somente o personagem que sai e o personagem que entra. Personagens intermediários continuam sequenciais.
