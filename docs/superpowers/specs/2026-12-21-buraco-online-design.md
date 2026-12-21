# Buraco online: documento de design

Data: 21/12/2026. Situação: aprovado por Thiago em 21/12/2026.

Marcações: **[Thiago]** = decidido por ele. **[Proposto]** = mostrado a ele na conversa, sem objeção. **[Escolha minha]** = preenchido por quem escreveu, a conferir.

## 1. Intenção

Thiago quer jogar Buraco online com os amigos, com as regras que o grupo já usa, e ter um ranking para ver quem vence mais. [Thiago]

**Objetivos**
- Partida completa em duplas, com o jogo fiscalizando as regras do grupo.
- Entrar por um link, no celular ou no computador, sem instalar nada.
- Quem está de fora assiste e entra no lugar de quem perdeu.
- Ranking individual de vitórias.

**Fora do escopo:** robôs, chat e voz, apostas, partidas com desconhecidos, 2 ou 3 jogadores, regras configuráveis, aplicativo de loja.

**Seria um fracasso se:** o jogo aplicasse uma regra diferente da do grupo; alguém conseguisse ver cartas alheias; uma partida se perdesse porque alguém caiu.

## 2. Regras

### 2.1 Cartas e distribuição
- 2 baralhos de 52, sem coringão: 104 cartas. O 2 é o curinga. [Proposto]
- 4 jogadores em 2 duplas, parceiros frente a frente, vez no sentido horário. [Thiago: duplas]
- 11 cartas para cada um, 2 mortos de 11, 38 cartas no monte. O lixo começa vazio. [Proposto; lixo vazio é escolha minha]
- Quem começa a primeira rodada é sorteado. Nas seguintes, começa o próximo no sentido horário. [Escolha minha]

### 2.2 A vez
1. Comprar: uma carta do monte **ou** o lixo inteiro, sem precisar justificar. O lixo é aberto e todos podem ver todas as cartas. [Thiago: aberto; Proposto: sem justificar]
2. Baixar jogos novos e aumentar os jogos da própria dupla, quantas vezes quiser. Opcional.
3. Descartar uma carta, o que encerra a vez.

Se o lixo tinha uma única carta e o jogador a pegou, ele não pode descartar essa mesma carta física na mesma vez. Isso evita uma rodada que não anda. Pelo mesmo motivo, baixar não pode deixá-lo só com essa carta na mão. [Escolha minha]

Não há limite de tempo por jogada. [Escolha minha, coerente com "a mesa espera"]

### 2.3 Jogos na mesa
- Só sequências do mesmo naipe, com 3 cartas ou mais. Trinca não vale. [Thiago]
- O Ás vale antes do 2 ou depois do Rei. A maior sequência é de Ás a Ás, com 14 cartas. A sequência não dá a volta (Q-K-A-2 com o 2 natural não vale). [Escolha minha]
- No máximo 1 curinga por jogo. Qualquer 2, de qualquer naipe, pode ser curinga. [Proposto]
- Um 2 do mesmo naipe, na posição do 2, é carta natural e não suja o jogo. Um jogo pode ter um 2 natural e mais um 2 como curinga. [Escolha minha] O 2 natural pode sair do lugar para cobrir uma falta: com 2-3-4-5 na mesa, entra o 7 e o jogo vira 3-4-5-2-7, sujo. Se o 6 chegar, o 2 volta e o jogo fica limpo. [Thiago]
- Quando chega a carta que o curinga substituía, ela ocupa o lugar e o curinga continua no jogo, indo para uma ponta livre. Se as duas estiverem livres, o jogador escolhe. Se o curinga for um 2 do mesmo naipe e couber na posição do 2, pode virar natural e o jogo fica limpo. Um curinga nunca volta para a mão. [Escolha minha]
- Dois jogos da mesa não podem ser unidos. A mesma dupla pode ter dois jogos do mesmo naipe. [Escolha minha]

### 2.4 Canastras
Canastra é um jogo com 7 cartas ou mais. [Proposto]

| Canastra | Bônus |
|---|---|
| Limpa (sem curinga) | 200 |
| Suja (com curinga) | 100 |
| De Ás a 2, limpa, as 13 cartas do naipe | 500, no lugar dos 200 [Thiago] |
| De Ás a Ás, limpa, 14 cartas | 1.000, no lugar dos 200 |
| De Ás a Ás com curinga | 100, como suja [Escolha minha] |

### 2.5 Mortos
A ideia é um morto para cada dupla. [Thiago]
- O **primeiro** morto de uma dupla pode ser pego direto (baixou todas as cartas) ou com descarte (descartou a última). [Thiago]
- Uma dupla pode pegar os dois. O **segundo** da mesma dupla só pode ser pego direto. [Thiago]
- O **último morto da mesa**, para qualquer dupla, só pode ser pego com 3 cartas ou mais no monte de compra, contadas no momento de pegar. [Thiago]
- Quando termina a vez de quem comprou a última carta do monte e ainda há morto na mesa, um morto vira o monte e o jogo segue. Ele não conta como pego por ninguém. [Thiago] Se havia dois, vira um de cada vez. [Escolha minha]
- A dupla que terminar a rodada sem ter pego nenhum morto perde 100 pontos, com ou sem batida. [Thiago; valer em toda rodada é leitura minha]
- Direto: a pessoa recebe as 11 cartas e continua a mesma vez, sem comprar de novo. Com descarte: recebe as cartas e a vez passa. [Proposto]

### 2.6 Bater
- Só pode bater depois que os 2 mortos tiverem saído da mesa, não importa por quem. [Thiago] Um morto que virou monte conta como saído. [Escolha minha]
- A dupla precisa ter ao menos uma canastra limpa. A de Ás a Ás limpa também serve. [Proposto]
- Pode bater direto ou com descarte. [Escolha minha]
- Vale 100 pontos. A dupla que não pegou nenhum morto também pode bater, mas paga a multa de 100 (2.5). [Proposto; multa: Thiago]

### 2.7 Quando a mão pode zerar

Uma única tabela, avaliada com os mortos na mesa, os já pegos pela dupla e o monte:

| Mortos na mesa | Situação | Zerar direto | Zerar com descarte |
|---|---|---|---|
| 2 | qualquer | pega morto | pega morto |
| 1 | monte com 3 ou mais, dupla ainda sem morto | pega morto | pega morto |
| 1 | monte com 3 ou mais, dupla já tem 1 | pega morto | proibido |
| 1 | monte com 2 ou menos | proibido | proibido |
| 0 | dupla tem canastra limpa | bate | bate |
| 0 | dupla sem canastra limpa | proibido | proibido |

Consequência: ao baixar, o jogador precisa ficar com cartas suficientes para terminar a vez. Se só pode zerar direto ou não pode zerar, baixar não pode deixá-lo com exatamente 1 carta. O jogo recusa a jogada e explica o motivo. A canastra limpa feita na própria jogada conta.

### 2.8 Vulnerável
Dupla com 1.500 pontos ou mais no início da rodada está vulnerável. [Thiago] Sua primeira baixada da rodada precisa somar pelo menos 75 pontos em valor de cartas, sem bônus, podendo juntar vários jogos na mesma jogada. [Proposto] Depois disso, a dupla baixa livremente até o fim da rodada.

### 2.9 Pontos e fim

| Carta | Valor [Escolha minha] |
|---|---|
| Ás | 15 |
| 2 | 10 |
| 8, 9, 10, J, Q, K | 10 |
| 3, 4, 5, 6, 7 | 5 |

- Pontos da rodada = cartas na mesa + bônus das canastras + 100 se bateu − cartas que sobraram nas mãos da dupla − 100 se não pegou nenhum morto.
- A rodada termina na batida ou quando termina a vez de quem comprou a última carta do monte sem haver morto na mesa. [Escolha minha para o segundo caso]
- **Sem batida, ninguém desconta a mão.** [Thiago] Com batida, as duas duplas descontam, inclusive o parceiro de quem bateu. [Escolha minha]
- A partida termina quando, no fim de uma rodada, alguma dupla tem 3.000 ou mais. [Thiago] Se as duas passarem, vence a maior. Em empate, joga-se outra rodada. [Escolha minha]

## 3. Mesa, espectadores e revezamento

- Quem cria a mesa é o dono e compartilha o link. Todos entram na sala de espera. Com 4 ou mais, o dono arruma as duplas ou sorteia, e inicia. Os demais assistem. [Escolha minha]
- O espectador vê a mesa, o lixo, o placar e a quantidade de cartas de cada um, nunca as mãos. [Proposto]
- A dupla vencedora continua. [Thiago] Depois da partida:
  - **Ninguém de fora:** revanche com as mesmas duplas, ou o dono rearruma.
  - **1 de fora:** sorteio animado entre os dois derrotados define quem sai. Quem fica faz dupla com quem esperava. [Thiago]
  - **2 ou mais de fora:** entram os 2 que esperam há mais tempo no lugar da dupla derrotada, que vai para o fim da fila. [Thiago e Proposto]
- "De fora" conta só quem está conectado na hora do revezamento. O desconectado é pulado, sem perder a posição na fila. Quem chega no meio da partida entra no fim dela. Entre os dois derrotados, a ordem na fila é sorteada. [Escolha minha]
- **Alguém caiu:** a mesa espera, sem prazo. Quem volta retoma o lugar com as mesmas cartas, em qualquer aparelho. A mesa mostra quem está ausente. [Thiago]
- O dono pode encerrar a partida sem contar para o ranking. [Proposto] Se o dono estiver ausente há mais de 5 minutos, qualquer um dos jogadores sentados pode fazer isso. [Escolha minha]
- **A próxima partida não começa sozinha:** o jogo monta as duplas pelo revezamento e o dono confirma. Se um dos quatro estiver ausente ou não quiser continuar, o dono pode esperar ou chamar o próximo da fila para o lugar dele. [Escolha minha]
- **Sair da mesa:** livre entre partidas e para quem assiste. Durante a partida não há substituição: ou a mesa espera, ou a partida é encerrada sem contar. [Escolha minha, coerente com "a mesa espera"]
- **Depois de uma partida encerrada sem contar**, todos voltam à sala de espera, sem derrotados nem sorteio, e o dono monta as duplas. A fila é mantida. [Escolha minha]
- **Dono ausente fora de uma partida** por mais de 5 minutos: a função passa para quem está conectado há mais tempo na mesa. Se ele sair da mesa, passa na hora. [Escolha minha]

## 4. Contas e ranking

- Nome único e senha curta, sem e-mail. [Proposto] Mínimo de 4 caracteres. Cinco erros seguidos bloqueiam o nome por 15 minutos. O aparelho lembra o login. [Escolha minha]
- Criar conta exige um código do grupo, já embutido nos links de convite, para estranhos não entrarem no ranking. [Escolha minha]
- Senha esquecida: Thiago redefine por um comando documentado. [Escolha minha]
- O ranking é individual: cada vitória da dupla conta 1 para cada jogador. Ordena por vitórias. Desempata por aproveitamento. Mostra vitórias, partidas e aproveitamento. [Thiago: vitórias; o resto é escolha minha]
- Só contam partidas terminadas.

## 5. Telas

Entrada, início (criar mesa, minhas mesas, ranking), sala de espera, mesa, resumo da rodada, fim de partida com sorteio, ranking. Tudo em português.

Mesa no celular, em pé:

```
┌──────────────────────────────┐
│ Nós 1.620 VUL   Eles 980   ☰ │
│          Ana (11)            │
│ Beto (7)          Caio (11)  │
│ ELES                         │
│  4♥ 5♥ 6♥    9♠ 10♠ J♠ Q♠    │
│ NÓS                          │
│  3♦ 4♦ 5♦ 6♦ 7♦ 8♦ 9♦ LIMPA  │
│ Monte 21  Mortos 1  Lixo 6 ▸ │
│  sua vez: compre uma carta   │
│ [sua mão, por naipe]         │
│ [ Baixar ]     [ Descartar ] │
└──────────────────────────────┘
```

- Joga-se tocando: selecionar cartas e tocar em Baixar, em um jogo da mesa ou em Descartar. Nada depende de arrastar.
- Para a baixada vulnerável, o jogador monta vários jogos antes de confirmar e vê a soma.
- Tocar no lixo mostra todas as cartas dele. Jogada recusada explica a regra em uma frase.
- Aviso claro de quem está na vez, da última jogada e de quem está ausente.
- Legível em telas de 360 px de largura. Naipes distinguíveis sem depender só da cor.
- Visual a cargo de quem constrói: mesa de feltro discreta, cartas grandes e legíveis.

## 6. Como construir

- **Página:** TypeScript, React e Vite, publicada na Vercel.
- **Regras:** módulo TypeScript puro, sem rede nem banco. Recebe estado e jogada e devolve novo estado ou erro. É a única fonte das regras, usada pelo servidor e, para dar retorno imediato, pela página.
- **Servidor:** Supabase Edge Functions. Autenticam, carregam a partida, aplicam o módulo de regras e gravam. O embaralhamento e os sorteios acontecem ali, com aleatoriedade criptográfica.
- **Sigilo:** nenhuma tabela é legível pela chave pública. A função devolve a cada um somente a visão permitida: a própria mão e as informações públicas. O conteúdo do monte e dos mortos nunca sai do servidor.
- **Atualização:** a cada jogada, o Supabase Realtime avisa só o número da nova versão, e cada tela busca sua visão. A tela também busca ao reconectar, ao voltar ao primeiro plano e periodicamente, caso um aviso se perca.
- **Concorrência:** cada partida tem um número de versão. Jogada enviada sobre versão antiga é recusada, e a tela se atualiza. Repetir o mesmo envio não duplica a jogada. O resultado final e o ranking são gravados na mesma transação.
- **Dados:** jogadores, sessões, mesas, participantes e fila, partidas (estado atual), registro de jogadas, resultados.
- Senhas guardadas com hash lento e sal. Tokens de sessão guardados só como hash.

**Testes:** o módulo de regras é escrito com testes primeiro, cobrindo cada linha da tabela 2.7, curingas, pontuação, vulnerabilidade e fim de rodada. Partidas simuladas com jogadas válidas aleatórias verificam que as 104 cartas sempre existem uma única vez e que ninguém fica sem jogada possível. Um teste confere que a visão de cada pessoa não contém cartas ocultas. Por fim, uma partida real com 4 sessões e um espectador.

## 7. Caminhos considerados

1. **Supabase + Vercel. Escolhido por Thiago.** Tudo fica gravado, combina com "a mesa espera" e já inclui o ranking. Em troca, cada jogada leva uma fração de segundo a mais, e o plano gratuito pode pausar o banco após cerca de uma semana sem uso.
2. **Servidor próprio sempre ligado.** Mais rápido, melhor para chat e animações ao vivo. Exige hospedagem que não durma e um banco à parte.

## 8. Limites

- Custo zero para um grupo de amigos, dentro dos planos gratuitos. [Escolha minha]
- Criar projetos no Supabase e na Vercel e publicar só com autorização explícita de Thiago.

## 9. A cargo de quem constrói

Nomes, estrutura de pastas, formato das tabelas, detalhes visuais, animações e textos, respeitando o que está acima.
