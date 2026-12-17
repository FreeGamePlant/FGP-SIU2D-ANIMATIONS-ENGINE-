# SIU Script — versão 3.7.0

## Comandos

- `PERSONAGEM.EXPRESSAO: "nome";` — define a expressão persistente.
- `PERSONAGEM.DIRECIONAMENTO: "esquerdo";` — direciona a face para a esquerda.
- `PERSONAGEM.DIRECIONAMENTO: "nulo";` — mantém a face frontal/central.
- `PERSONAGEM.DIRECIONAMENTO: "direito";` — direciona a face para a direita.
- `PERSONAGEM.FALA: "Texto" @2.5;` — cria uma fala; duração é opcional.
- `PERSONAGEM.PAUSA: 1.2;` — cria uma pausa com duração obrigatória.
- `BKG.STARS: true;` — ativa ou reativa o campo estrelado.
- `BKG.STARS: false;` — oculta as estrelas e mantém o fundo preto absoluto.

O comando `BKG.STARS` altera o estado do fundo a partir do próximo evento da linha do tempo. O estado inicial é estrelado e permanece ativo até ser alterado.

## As três transições

### 1. Suave — crossfade

```javascript
TRANSITION: "suave";
```

Crossfade entre o personagem anterior e o próximo. Não recebe parâmetros e fica reservado para momentos especiais.

### 2. Replacement — troca direta clássica

```javascript
TRANSITION: "replacement", ["Dir"];
TRANSITION: "replacement", ["Esc"];
```

- `"Dir"`: personagem anterior sai pela direita; próximo entra pela esquerda.
- `"Esc"`: personagem anterior sai pela esquerda; próximo entra pela direita.
- Mostra somente os dois personagens da troca, sem astros intermediários.
- Recupera a curva smoothstep original e duração de até 0,7 segundo.

### 3. Rolling — percurso entre astros

```javascript
TRANSITION: "rolling", ["marte", "urano"];
```

Percorre a ordem oficial dos astros entre o personagem anterior e o próximo, inserindo os intermediários como eventos silenciosos sequenciais.
- O primeiro identificador corresponde ao personagem anterior; o segundo, ao próximo.
- O sentido do percurso é calculado automaticamente.
- Cada etapa intermediária dura 0,28 segundo.
- Mantém o comportamento automático introduzido na versão 3.3.

## Ordem oficial dos astros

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

## Regras gerais de transição

- Sempre que o próximo evento pertencer a um personagem diferente, declare uma transição antes dele.
- Use `suave` para crossfade.
- Use `replacement`, [`"Dir"`] ou [`"Esc"`] para troca direta.
- Use `rolling`, [`"origem"`, `"destino"`] para percorrer os astros intermediários.
- Não use transição entre fala e pausa do mesmo personagem.
- Não use transição antes do primeiro personagem.
- Não deixe uma transição sem um evento seguinte de outro personagem.

## Regra obrigatória de direcionamento

Toda instrução `FALA` precisa de uma instrução `DIRECIONAMENTO` válida antes dela. O direcionamento é consumido quando uma fala é processada; ele não é herdado por falas posteriores. Se estiver ausente ou inválido, a análise falha e a geração é bloqueada.

Os valores canônicos são exatamente:

| Valor | Resultado |
|---|---|
| `esquerdo` | A camada facial é espelhada para olhar à esquerda. |
| `nulo` | A camada facial fica na orientação central/frontal, sem espelhamento. |
| `direito` | A camada facial mantém a orientação padrão para a direita. |

## Histórico da versão 3.3 — primeira versão de Rolling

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


## v3.7.0 — três estilos de transição

- Restaurado o Replacement clássico com direção manual Dir/Esc e troca direta entre dois personagens.
- O percurso automático com personagens intermediários foi renomeado para Rolling.
- Mantida a transição Suave como crossfade independente.
- Replacement usa até 0,7 s; cada etapa de Rolling usa 0,28 s.
