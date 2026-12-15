# SIU Script — versão 3.2

## Comandos

- `PERSONAGEM.EXPRESSAO: "nome";` — define a expressão persistente.
- `PERSONAGEM.DIRECIONAMENTO: "esquerdo";` — direciona a face para a esquerda.
- `PERSONAGEM.DIRECIONAMENTO: "nulo";` — mantém a face frontal/central.
- `PERSONAGEM.DIRECIONAMENTO: "direito";` — direciona a face para a direita.
- `PERSONAGEM.FALA: "Texto" @2.5;` — cria uma fala; duração é opcional.
- `PERSONAGEM.PAUSA: 1.2;` — cria uma pausa com duração obrigatória.
- `TRANSITION: "suave";` — prepara uma transição suave obrigatória para a troca ao próximo personagem.

## Regra de transição entre personagens

Sempre que o próximo evento pertencer a um personagem diferente do evento anterior, declare `TRANSITION: "suave";` antes do próximo evento.

A transição é um crossfade: o personagem anterior desaparece enquanto o novo aparece. Ela dura até 0,45 segundo e acontece dentro do tempo do próximo evento, sem acrescentar duração ao roteiro.

- A transição deve ser usada somente quando o personagem mudar.
- Não use transição entre uma fala e uma pausa do mesmo personagem.
- Não use transição antes do primeiro personagem.
- Não deixe uma transição sem um evento seguinte de outro personagem.
- O único valor disponível nesta versão é `"suave"`.

## Regra obrigatória de direcionamento

Toda instrução `FALA` precisa de uma instrução `DIRECIONAMENTO` válida antes dela. O direcionamento é consumido quando uma fala é processada; ele não é herdado por falas posteriores. Se estiver ausente ou inválido, a análise falha e a geração é bloqueada.

Os valores canônicos são exatamente:

| Valor | Resultado |
|---|---|
| `esquerdo` | A camada facial é espelhada para olhar à esquerda. |
| `nulo` | A camada facial fica na orientação central/frontal, sem espelhamento. |
| `direito` | A camada facial mantém a orientação padrão para a direita. |

## Exemplo completo

```javascript
TERRA.EXPRESSAO: "normal";
TERRA.DIRECIONAMENTO: "nulo";
TERRA.FALA: "Precisamos conversar." @2;
TERRA.PAUSA: 1.5;

// Troca de personagem: transição obrigatória.
TRANSITION: "replacement", ["Esc"];

MARTE.DIRECIONAMENTO: "direito";
MARTE.FALA: "Estou ouvindo." @2;

// Mesmo personagem: nenhuma transição.
MARTE.PAUSA: 1;

// Outra troca: nova transição obrigatória.
TRANSITION: "replacement", ["Dir"];

JUPITER.DIRECIONAMENTO: "nulo";
JUPITER.FALA: "KKKKKK! CHEGUEI!" @2;
```

## Notas de migração

- `OLHAR` foi substituído por `DIRECIONAMENTO`.
- Roteiros antigos com falas sem direcionamento serão rejeitados até receberem os novos comandos.
- A partir da v3.2, toda troca de personagem precisa de `TRANSITION: "suave";` ou `TRANSITION: "replacement", ["Esc"];` / `TRANSITION: "replacement", ["Dir"];`.
- `EXPRESSAO` continua persistente até ser alterada.
- `PAUSA` não exige direcionamento.
- Duração aceita ponto ou vírgula decimal, por exemplo `@2.5` ou `@2,5`.
- Não existe fade-in automático entre eventos; a transição acontece apenas quando declarada para trocar de personagem.

## TRANSITION

A transição é declarada antes do evento do novo personagem:

| Sintaxe | Comportamento |
|---|---|
| `TRANSITION: "suave";` | Crossfade: o personagem anterior desaparece enquanto o próximo aparece. |
| `TRANSITION: "replacement", ["Esc"];` | O personagem anterior sai pela esquerda; o próximo entra pela direita e para no centro. |
| `TRANSITION: "replacement", ["Dir"];` | O personagem anterior sai pela direita; o próximo entra pela esquerda e para no centro. |

`Esc` e `Dir` são abreviações reservadas para esquerda e direita. A duração de replacement é de até 0,7 segundo, sem acrescentar tempo à duração do evento. O nome e a legenda do evento novo permanecem fixos durante o movimento.

## Histórico da versão 3.2

1. Mantida a transição `suave` (crossfade).
2. Adicionada a transição `replacement` com direções `Esc` e `Dir`.
3. Movimento simultâneo: o personagem anterior sai da tela e o próximo entra até o centro.
4. Movimento com aceleração e desaceleração suaves, sem alterar a duração total do roteiro.

## Histórico da versão 3.1

1. Novo comando independente `TRANSITION: "suave";`.
2. Validação de transição obrigatória em mudanças de personagem.
3. Crossfade entre o personagem anterior e o próximo.
4. Remoção do fade-in automático em todos os eventos.
5. Eventos consecutivos do mesmo personagem continuam sem transição.
