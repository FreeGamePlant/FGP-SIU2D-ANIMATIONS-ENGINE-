# SIU Script v3.0

## Comandos

- `PERSONAGEM.EXPRESSAO: "nome";` — define a expressão persistente.
- `PERSONAGEM.DIRECIONAMENTO: "esquerdo";` — direciona a face para a esquerda.
- `PERSONAGEM.DIRECIONAMENTO: "nulo";` — mantém a face frontal/central.
- `PERSONAGEM.DIRECIONAMENTO: "direito";` — direciona a face para a direita.
- `PERSONAGEM.FALA: "Texto" @2.5;` — cria uma fala; duração é opcional.
- `PERSONAGEM.PAUSA: 1.2;` — cria uma pausa com duração obrigatória.

## Regra obrigatória de direcionamento

Toda instrução `FALA` precisa de uma instrução `DIRECIONAMENTO` válida antes dela. O direcionamento é consumido quando uma fala é processada; ele não é herdado por falas posteriores. Se estiver ausente ou inválido, a análise falha e a geração é bloqueada.

Os valores canônicos são exatamente:

| Valor | Resultado |
|---|---|
| `esquerdo` | A camada facial é espelhada para olhar à esquerda. |
| `nulo` | A camada facial fica na orientação central/frontal, sem espelhamento. |
| `direito` | A camada facial mantém a orientação padrão para a direita. |

## Exemplo

```javascript
TERRA.EXPRESSAO: "normal";
TERRA.DIRECIONAMENTO: "nulo";
TERRA.FALA: "Olá, Sistema Solar!" @2.5;

MARTE.DIRECIONAMENTO: "direito";
MARTE.FALA: "Terra, precisamos conversar." @2;

TERRA.DIRECIONAMENTO: "esquerdo";
TERRA.FALA: "O que aconteceu?" @1.5;

MARTE.DIRECIONAMENTO: "nulo";
MARTE.FALA: "Isso vai dar problema..." @2;
```

## Notas de migração

- `OLHAR` foi substituído por `DIRECIONAMENTO`.
- Roteiros antigos que contenham falas sem direcionamento serão rejeitados até receberem os novos comandos.
- `EXPRESSAO` continua persistente até ser alterada.
- `PAUSA` não exige direcionamento.
- Duração aceita ponto ou vírgula decimal, por exemplo `@2.5` ou `@2,5`.

## V3 — frentes de evolução

1. Transições suaves de entrada entre eventos.
2. Position Lab com posição X/Y do astro, escala do astro, posição e escala facial e orientação.
3. SIU Script com direcionamento obrigatório e validação antes da geração.
4. Exportação com encerramento no último quadro do roteiro, sem cauda congelada artificial, e validação mais rigorosa da duração do MP4.
5. Manifesto centralizado de personagens/expressões e biblioteca visual.
6. Direcionamento contextual por fala (`esquerdo`, `nulo`, `direito`).
