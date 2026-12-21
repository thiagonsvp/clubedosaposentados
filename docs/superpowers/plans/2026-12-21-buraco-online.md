# Buraco online: plano de construção

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** um jogo de Buraco em duplas no navegador, com as regras do grupo, espectadores, revezamento e ranking.

**Architecture:** as regras e a mesa são funções TypeScript puras. Um único handler HTTP (`Request -> Response`) autentica, aplica essas funções dentro de uma transação Postgres e devolve só a visão permitida. O mesmo handler roda na Edge Function do Supabase e em um servidor local de desenvolvimento.

**Tech Stack:** TypeScript, React, Vite, wouter, Vitest, PGlite (Postgres embutido, para testes e desenvolvimento sem Docker), postgres.js, supabase-js (só Realtime na página), Playwright, Supabase, Vercel.

**Spec:** `docs/superpowers/specs/2026-12-21-buraco-online-design.md`

## Global Constraints

- Node 24. Sem Docker e sem Deno instalados: nada nos testes pode depender deles.
- Código compartilhado fica em `supabase/functions/_shared/`, usa só APIs Web padrão, imports relativos com extensão `.ts` e sintaxe apagável (sem `enum`, sem parameter properties), para rodar em Node, Deno e Vite.
- Textos para o usuário em português. Identificadores em inglês.
- Nenhuma mão alheia, monte ou morto sai do servidor. Aleatoriedade sempre por `crypto.getRandomValues`, injetada como `RandomInt`.
- Regras com valores exatos: 104 cartas, 11 por mão, 2 mortos de 11, monte 38; canastra 7+; limpa 200, suja 100, Ás a Ás limpa 1.000; batida 100; vulnerável com 1.500 e baixada de 75; partida em 3.000; Ás 15, 2 e 8 a K 10, 3 a 7 5.
- Senha com no mínimo 4 caracteres; 5 erros bloqueiam por 15 minutos; dono ausente após 5 minutos.
- Interface utilizável em 360 px, sem arrastar; naipe distinguível sem depender só da cor.
- Testes rodam em paralelo; nenhuma verificação passa de cerca de 1 minuto.
- Criar projetos na nuvem e publicar só na Tarefa 10, com autorização explícita de Thiago.

## Review Focus

1. Toque duplo ou reenvio por rede ruim: a jogada acontece uma vez só (Tarefa 6).
2. O mesmo jogador aberto no celular e no computador: os dois veem a mesma mão, e a jogada em tela velha é recusada sem estrago (Tarefa 6).
3. "Ana", "ana " e "ANA" são o mesmo nome, para ninguém duplicar ou imitar alguém no ranking (Tarefa 5).
4. Seleção de cartas que ficou velha após atualização: cartas que saíram da mão somem da seleção (Tarefa 8).
5. Mão com 30 ou mais cartas após pegar o lixo: todas continuam visíveis e tocáveis em 360 px (Tarefa 8, conferida na 9).

## Estrutura de arquivos

```
supabase/config.toml
supabase/migrations/0001_init.sql
supabase/functions/api/index.ts          liga o handler ao Supabase
supabase/functions/_shared/
  game/cards.ts  melds.ts  round.ts  match.ts  view.ts
  table/table.ts  rotation.ts
  server/db.ts  auth.ts  store.ts  handler.ts
dev/server.ts                            handler + PGlite, só local
scripts/redefinir-senha.ts
src/api.ts  useTable.ts  selection.ts  App.tsx  main.tsx  styles.css
src/screens/   Entrada  Inicio  Sala  Mesa  ResumoRodada  FimPartida  Ranking
src/components/ Card  Hand  Meld  DiscardPile
tests/  (um arquivo por módulo)   e2e/
```

---

### Task 1: Projeto, cartas e jogos na mesa

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `.gitignore`, `supabase/functions/_shared/game/cards.ts`, `supabase/functions/_shared/game/melds.ts`
- Test: `tests/cards.test.ts`, `tests/melds.test.ts`

**Interfaces — Produces:**

```ts
// cards.ts
type CardId = number                       // 0..103
type Suit = 'S' | 'H' | 'D' | 'C'
type RandomInt = (maxExclusive: number) => number
suitOf(c: CardId): Suit                    // 'SHDC'[floor((c % 52) / 13)]
rankOf(c: CardId): number                  // (c % 13) + 1; 1 = Ás, 13 = Rei
valueOf(c: CardId): number
shuffledDeck(rnd: RandomInt): CardId[]     // Fisher-Yates
cryptoRandomInt: RandomInt                 // com rejeição, sem viés
// melds.ts
type WildSide = 'low' | 'high'
interface Meld { id: string; suit: Suit; low: number; cards: CardId[]; wildIndex: number | null }
type MeldError = 'TOO_SHORT' | 'MIXED_SUITS' | 'NOT_SEQUENCE'
buildMeld(id: string, cards: CardId[], side?: WildSide): Meld | MeldError   // side padrão 'high'
wildSides(cards: CardId[]): WildSide[]     // 2 itens só quando o jogador precisa escolher
meldBonus(m: Meld): 0 | 100 | 200 | 1000
isCleanCanasta(m: Meld): boolean
```

`cards` fica em ordem de posição. Posições vão de 1 (Ás baixo) a 14 (Ás alto).

- [ ] **Step 1:** `git init`, criar branch `feat/buraco`, instalar `typescript vite vitest react react-dom @vitejs/plugin-react wouter @supabase/supabase-js postgres @electric-sql/pglite @playwright/test` e tipos. Scripts: `dev`, `dev:api`, `build`, `test` (`vitest run`), `typecheck`, `e2e`. No tsconfig: `strict`, `allowImportingTsExtensions`, `erasableSyntaxOnly`, `noEmit`. `.gitignore` inclui `node_modules`, `dist`, `.env*`, `.dev-data`. Commitar os documentos já existentes.
- [ ] **Step 2: Testes que falham.** Usar o auxiliar `c('5H')`, `c('5H', 2)` (segundo baralho), criado em `tests/helpers.ts`.

| Teste | Entrada | Esperado |
|---|---|---|
| baralho | `shuffledDeck` | 104 ids distintos |
| valores | A, 2, 3, 7, 8, K | 15, 10, 5, 5, 10, 10 |
| simples, fora de ordem | 6H 4H 5H | low 4, sem curinga |
| curto / naipes / trinca | 4H 5H; 4H 5H 6S; 7H 7H 7H | TOO_SHORT; MIXED_SUITS; NOT_SEQUENCE |
| Ás baixo e alto | AH 2H 3H; QH KH AH | low 1 limpo; low 12 |
| não dá a volta | KH AH 2H 3H | NOT_SEQUENCE |
| curinga no meio | 4H 2S 6H | low 4, wildIndex 1 |
| curinga na ponta | 4H 5H 2S, low / high | low 3 / low 4; `wildSides` tem 2 |
| dois curingas | 4H 2S 2C 7H | NOT_SEQUENCE |
| 2 natural + curinga | 2H 3H 2S 5H | low 2, wildIndex 2 |
| curinga vira natural | 2H 3H 4H 5H | wildIndex null |
| substituído | 4H 5H 6H 2S | curinga em ponta, `wildSides` tem 2 |
| 14 cartas | A a A limpo; o mesmo com 1 curinga | 1000; 100 |
| bônus | 6 cartas; 7 limpas; 7 com curinga | 0; 200; 100 |

- [ ] **Step 3:** `npx vitest run tests/cards.test.ts tests/melds.test.ts`. Esperado: FAIL, módulos inexistentes.
- [ ] **Step 4: Implementar.** Algoritmo de `buildMeld`: o naipe vem das cartas que não são 2 (se não houver, NOT_SEQUENCE). Para cada janela de `n` posições dentro de 1..14, casar cada posição com uma carta natural do naipe (posições 1 e 14 aceitam Ás, a 2 aceita o 2 do naipe). A janela serve se falta no máximo uma posição e a única carta sobrando é um 2. Preferir janela sem curinga; em empate, usar `side`.
- [ ] **Step 5:** repetir o comando e `npm run typecheck`. Esperado: PASS.
- [ ] **Step 6:** commit `feat: cartas e jogos na mesa`.

---

### Task 2: Rodada

**Files:** Create `supabase/functions/_shared/game/round.ts`; Test `tests/round.test.ts`

**Interfaces — Consumes:** Tarefa 1. **Produces:**

```ts
type Seat = 0 | 1 | 2 | 3
type Team = 0 | 1                          // teamOf(seat) = seat % 2
interface Round {
  hands: CardId[][]; stock: CardId[]; discard: CardId[]; mortos: CardId[][]
  melds: [Meld[], Meld[]]; mortosTaken: [number, number]
  opened: [boolean, boolean]; vulnerable: [boolean, boolean]
  turn: Seat; starter: Seat; phase: 'draw' | 'play' | 'over'
  soleDiscard: CardId | null               // carta única pega do lixo nesta vez
  nextMeldId: number; wentOut: Seat | null
}
type Action =
  | { type: 'draw'; from: 'stock' | 'discard' }
  | { type: 'meld'; melds: { cards: CardId[]; side?: WildSide }[] }
  | { type: 'extend'; meldId: string; cards: CardId[]; side?: WildSide }
  | { type: 'discard'; card: CardId }
type RuleError = MeldError | 'NOT_YOUR_TURN' | 'WRONG_PHASE' | 'CARD_NOT_IN_HAND' | 'PILE_EMPTY'
  | 'NOT_YOUR_MELD' | 'NEEDS_75' | 'SAME_CARD_BACK' | 'CANNOT_EMPTY_HAND' | 'WOULD_BE_STUCK'
dealRound(starter: Seat, vulnerable: [boolean, boolean], rnd: RandomInt): Round
emptyHandOutcome(r: Round, team: Team): { direct: 'morto' | 'out' | null; discard: 'morto' | 'out' | null }
applyAction(r: Round, seat: Seat, a: Action): { ok: true; round: Round } | { ok: false; error: RuleError }
scoreRound(r: Round): [RoundScore, RoundScore]   // { table, bonus, out, hand, total }
```

`applyAction` não altera a entrada. `RULE_MESSAGES: Record<RuleError, string>` traz a frase em português de cada erro.

- [ ] **Step 1: Testes que falham:**
  - `dealRound`: mãos 11 ×4, mortos 11 ×2, monte 38, lixo vazio, fase `draw`.
  - Vez: jogar fora da vez, comprar duas vezes e descartar sem comprar são recusados. Descarte passa para `(turn + 1) % 4`.
  - Lixo: pegar leva todas as cartas; lixo vazio dá PILE_EMPTY.
  - Carta única do lixo: devolver a mesma dá SAME_CARD_BACK; devolver a gêmea do outro baralho é aceito; baixar ficando só com ela dá WOULD_BE_STUCK.
  - `emptyHandOutcome`: um caso para cada linha da tabela 2.7 da spec, mais monte exatamente 2 e exatamente 3.
  - Morto direto: mão zerada ao baixar recebe 11, mesma vez, fase `play`, monte intacto. Com descarte: recebe 11 e a vez passa.
  - Segundo morto da mesma dupla: direto aceito; baixar deixando 1 carta dá WOULD_BE_STUCK; descartar a última dá CANNOT_EMPTY_HAND. A outra dupla, sem morto, pode com descarte.
  - Bater: recusado com morto na mesa e recusado sem canastra limpa; aceito quando a canastra limpa nasce na própria jogada; dupla sem morto pode bater se os 2 já saíram. Resultado: `phase 'over'`, `wentOut` preenchido.
  - Vulnerável: 70 pontos dá NEEDS_75; dois jogos somando 75 na mesma jogada passam; a baixada seguinte não tem mínimo.
  - `extend`: jogo da outra dupla dá NOT_YOUR_MELD. Jogada com vários jogos é tudo ou nada.
  - Carta repetida na mesma jogada dá CARD_NOT_IN_HAND.
  - Fim do monte: quem compra a última carta termina a vez e a rodada acaba com `wentOut` null.
  - `scoreRound`: com batida, as duas duplas descontam a mão, incluindo o parceiro de quem bateu, e quem bateu ganha 100. Sem batida, `hand` é 0 para ambas.
- [ ] **Step 2:** `npx vitest run tests/round.test.ts`. Esperado: FAIL.
- [ ] **Step 3: Implementar.** Após baixar ou aumentar, com `h` cartas na mão e o resultado calculado já com os novos jogos: `h = 0` exige `direct`; `h = 1` exige `discard` não nulo e carta diferente de `soleDiscard`. Senão, CANNOT_EMPTY_HAND ou WOULD_BE_STUCK.
- [ ] **Step 4:** repetir. Esperado: PASS.
- [ ] **Step 5:** commit `feat: regras da rodada`.

---

### Task 3: Partida, visão e simulação

**Files:** Create `game/match.ts`, `game/view.ts` (em `_shared/`); Test `tests/match.test.ts`, `tests/view.test.ts`, `tests/simulation.test.ts`

**Interfaces — Consumes:** Tarefa 2. **Produces:**

```ts
interface Match {
  scores: [number, number]; roundNumber: number; round: Round
  status: 'playing' | 'round_over' | 'finished'; winner: Team | null
  history: [RoundScore, RoundScore][]; lastMove: { seat: Seat; text: string } | null
}
type MatchAction = Action | { type: 'next_round' }
newMatch(rnd: RandomInt): Match
applyMatch(m: Match, seat: Seat, a: MatchAction, rnd: RandomInt): { ok: true; match: Match } | { ok: false; error: RuleError }
interface MatchView {
  scores; roundNumber; status; winner; history; lastMove; turn; phase; melds; discard
  mortosTaken; vulnerable; opened; stockCount: number; mortosCount: number
  handCounts: number[]; hand: CardId[] | null; soleDiscard: CardId | null; wentOut: Seat | null
}
viewFor(m: Match, seat: Seat | null): MatchView    // null = espectador
```

`lastMove.text` nunca revela carta comprada do monte. `soleDiscard` só vai para quem está na vez.

- [ ] **Step 1: Testes que falham:** 1.500 no início da rodada deixa vulnerável e 1.499 não; pontuação pode ficar negativa; 3.000 exatos encerra; as duas acima de 3.000, vence a maior; empate acima de 3.000 fica `round_over`; `next_round` avança o iniciante em 1 e só é aceito em `round_over`, por qualquer jogador sentado.
- [ ] **Step 2: Teste de sigilo.** `JSON.stringify(viewFor(...))` construído campo a campo: para cada assento e para o espectador, nenhuma lista contém cartas de outras mãos, do monte ou dos mortos; as chaves do objeto são exatamente as de `MatchView`.
- [ ] **Step 3: Simulação.** Gerador com semente, política aleatória que prefere baixar quando pode, 300 partidas em 4 arquivos ou `describe.concurrent`, limitadas a 60 s no total. Após cada jogada: as 104 cartas existem uma vez, e quem está na vez tem ao menos uma jogada legal. Toda rodada termina. Conferir que a amostra incluiu batidas, segundo morto direto e fim por monte vazio.
- [ ] **Step 4:** `npx vitest run tests/match.test.ts tests/view.test.ts tests/simulation.test.ts`: FAIL. Implementar `match.ts` e `view.ts`. Repetir: PASS.
- [ ] **Step 5:** commit `feat: partida, visao por jogador e simulacao`.

---

### Task 4: Mesa, fila e revezamento

**Files:** Create `_shared/table/rotation.ts`, `_shared/table/table.ts`; Test `tests/rotation.test.ts`, `tests/table.test.ts`

**Interfaces — Consumes:** Tarefa 3. **Produces:**

```ts
type Seats = (string | null)[]                  // 4 ids de jogador
interface Draw { candidates: [string, string]; out: string }
rotate(seats: Seats, winner: Team, queue: string[], online: Set<string>, rnd: RandomInt):
  { seats: Seats; queue: string[]; draw: Draw | null }

interface Presence { online: boolean; connectedSince: number; lastSeen: number }
interface TableState {
  ownerId: string; members: Record<string, string>   // id -> nome
  seats: Seats; queue: string[]; phase: 'lobby' | 'playing'; match: Match | null
  lastResult: { winners: string[]; losers: string[]; scores: [number, number]; draw: Draw | null } | null
}
type TableCommand =
  | { type: 'join'; name: string } | { type: 'leave' }
  | { type: 'arrange'; seats: Seats } | { type: 'shuffle' } | { type: 'replace'; seat: Seat }
  | { type: 'start' } | { type: 'annul' } | { type: 'play'; action: MatchAction }
type TableError = RuleError | 'NOT_MEMBER' | 'NOT_OWNER' | 'NOT_SEATED' | 'MATCH_RUNNING'
  | 'NO_MATCH' | 'SEATS_NOT_READY' | 'NOBODY_WAITING' | 'BAD_SEATS'
interface Ctx { now: number; presence: Map<string, Presence>; rnd: RandomInt }
newTable(ownerId: string, name: string): TableState
applyTable(t: TableState, actor: string, cmd: TableCommand, ctx: Ctx):
  { ok: true; table: TableState; ended?: 'finished' | 'annulled' } | { ok: false; error: TableError }
effectiveOwner(t: TableState, ctx: Ctx): string
```

- [ ] **Step 1: Testes de `rotate` que falham:** 0 de fora mantém tudo; 1 online sorteia entre os dois derrotados, quem sai vai ao fim da fila e quem esperava ocupa o lugar dele; 2+ online entram os 2 primeiros online e os derrotados vão ao fim em ordem sorteada; 2 na fila com 1 offline é tratado como 1 de fora e o offline mantém a posição; vencedores nunca mudam de assento.
- [ ] **Step 2: Testes de `applyTable` que falham:**
  - `join` na sala de espera ocupa o primeiro assento livre; com partida em andamento ou mesa cheia vai ao fim da fila; repetido não duplica.
  - `start` exige dono e 4 assentos ocupados por pessoas online. `arrange` e `shuffle` só pelo dono e fora de partida; `arrange` recusa repetidos e não membros; quem sai do assento vai ao fim da fila.
  - `replace` põe o próximo online da fila e manda o substituído ao fim; sem ninguém, NOBODY_WAITING.
  - `leave` de quem está jogando dá MATCH_RUNNING; do espectador é livre; do dono passa a função na hora ao online com menor `connectedSince`.
  - `annul`: dono sempre; sentado só com o dono ausente há mais de 5 min; espectador nunca. Volta à sala sem `lastResult`, fila mantida.
  - Dono ausente há mais de 5 min fora de partida: `effectiveOwner` é o online conectado há mais tempo, e um comando dele grava `ownerId`.
  - `play` de espectador dá NOT_SEATED. Jogada que termina a partida devolve `ended: 'finished'`, preenche `lastResult`, aplica `rotate` e volta para `lobby` sem iniciar outra.
- [ ] **Step 3:** `npx vitest run tests/rotation.test.ts tests/table.test.ts`: FAIL. Implementar. Repetir: PASS.
- [ ] **Step 4:** commit `feat: mesa, fila e revezamento`.

---

### Task 5: Banco e contas

**Files:** Create `supabase/migrations/0001_init.sql`, `_shared/server/db.ts`, `_shared/server/auth.ts`, `scripts/redefinir-senha.ts`; Test `tests/auth.test.ts`, `tests/schema.test.ts`

**Interfaces — Produces:**

```ts
// db.ts
interface Sql { query<T>(text: string, params?: unknown[]): Promise<T[]> }
interface Db extends Sql { tx<T>(fn: (sql: Sql) => Promise<T>): Promise<T> }
pgliteDb(p: PGlite): Db
postgresDb(url: string): Db                // postgres.js, prepare: false
// auth.ts
class ApiError extends Error { code: string; status: number }
interface Session { token: string; playerId: string; name: string }
register(db: Db, i: { name: string; pin: string; groupCode: string }, env: { groupCode: string }, now: Date): Promise<Session>
login(db: Db, i: { name: string; pin: string }, now: Date): Promise<Session>
authenticate(db: Db, token: string): Promise<{ playerId: string; name: string }>
resetPin(db: Db, name: string, pin: string): Promise<void>   // zera bloqueio e apaga sessões
```

Adaptadores ficam atrás de import dinâmico ou arquivos separados se o bundle da Edge Function puxar o PGlite.

Migração: schema `buraco` (não exposto na API do Supabase), RLS ligado em todas as tabelas e nenhuma policy.

| Tabela | Colunas |
|---|---|
| players | id uuid pk, name text, name_key text unique, pin_hash text, failed_attempts int, locked_until timestamptz, created_at |
| sessions | token_hash text pk, player_id fk, created_at |
| tables | id uuid pk, state jsonb, version bigint, created_at, updated_at |
| table_members | (table_id, player_id) pk, last_seen, connected_since |
| matches | id uuid pk, table_id fk, status (`finished`, `annulled`), scores int[], ended_at |
| match_players | (match_id, player_id) pk, team smallint, won boolean |
| moves | id bigint identity pk, table_id fk, player_id fk, request_id uuid unique, version bigint, command jsonb, created_at |

Índices em todas as chaves estrangeiras não cobertas por pk.

- [ ] **Step 1:** ler a skill `supabase:supabase-postgres-best-practices` antes de escrever o SQL.
- [ ] **Step 2: Testes que falham,** com PGlite em memória e a migração real:
  - Schema: a migração aplica; todas as tabelas de `buraco` têm RLS e zero policies.
  - Registro: código errado dá BAD_GROUP_CODE; senha de 3 caracteres dá PIN_TOO_SHORT; nome de 2 a 20 caracteres, senão BAD_NAME.
  - Depois de "Ana", registrar "ana " ou "ANA" dá NAME_TAKEN, e login com "ana" funciona.
  - Senha e token não aparecem em texto puro no banco.
  - 5 erros: a 6ª tentativa, mesmo certa, dá LOCKED; após 15 min funciona; acerto zera a contagem.
  - Nome inexistente e senha errada dão o mesmo erro, BAD_LOGIN. `resetPin` invalida sessões antigas.
- [ ] **Step 3:** `npx vitest run tests/schema.test.ts tests/auth.test.ts`: FAIL. Implementar com PBKDF2-SHA-512, 210.000 iterações, sal de 16 bytes, via WebCrypto; token de 32 bytes guardado como SHA-256; `name_key` = NFKC, espaços aparados e colapsados, minúsculas. Repetir: PASS.
- [ ] **Step 4:** `scripts/redefinir-senha.ts <nome> <nova senha>` lê `DATABASE_URL` do ambiente e chama `resetPin`.
- [ ] **Step 5:** commit `feat: banco e contas`.

---

### Task 6: Servidor

**Files:** Create `_shared/server/store.ts`, `_shared/server/handler.ts`, `supabase/functions/api/index.ts`, `supabase/config.toml`, `dev/server.ts`; Test `tests/handler.test.ts`

**Interfaces — Consumes:** Tarefas 3, 4 e 5. **Produces:**

```ts
createHandler(deps: {
  db: Db; groupCode: string; now: () => Date; rnd: RandomInt
  notify: (tableId: string, version: number) => Promise<void>
}): (req: Request) => Promise<Response>

interface TableView {
  id: string; version: number; phase: 'lobby' | 'playing'; ownerId: string; mySeat: Seat | null
  members: { id: string; name: string; online: boolean }[]; seats: Seats; queue: string[]
  lastResult: TableState['lastResult']; match: MatchView | null; canAnnul: boolean
}
interface RankingRow { playerId: string; name: string; wins: number; matches: number; rate: number }
```

`POST` JSON com `{ op, ... }`; token em `Authorization: Bearer`. Sucesso `{ ok: true, data }`; erro `{ ok: false, error: { code, message } }`, com mensagem em português.

| op | entrada | saída |
|---|---|---|
| register / login | nome, senha (e código) | `Session & { groupCode }` |
| createTable | — | `{ tableId }`, já como membro |
| myTables | — | `{ id, phase, names }[]` |
| view | tableId, knownVersion? | `TableView` |
| command | tableId, version, requestId, cmd | `TableView` |
| ranking | — | `RankingRow[]` |

- [ ] **Step 1: Testes que falham,** via `Request` real sobre PGlite:
  - Sem token: 401. Não membro em `view`: NOT_MEMBER; o comando `join` resolve.
  - Fluxo: 4 registros, mesa, `start`, jogada válida sobe `version` em 1 e chama `notify` uma vez.
  - Versão antiga: STALE_VERSION e estado igual. `join` e `leave` não exigem versão.
  - Mesmo `requestId` enviado duas vezes, em sequência e em paralelo: uma jogada só, as duas respostas com a visão atual.
  - Duas sessões do mesmo jogador recebem a mesma mão; após jogar em uma, a outra com versão velha é recusada.
  - `view` de cada um dos 4 e do espectador não contém cartas ocultas nem o estado bruto.
  - Presença: visto há até 25 s é online; lacuna maior reinicia `connected_since`.
  - Partida levada a 2.990 por estado gravado e terminada por jogada: `matches` e 4 linhas em `match_players` na mesma transação; ranking +1 para os dois vencedores. Partida anulada não altera o ranking.
  - Ranking ordena por vitórias, depois aproveitamento; jogador sem partidas aparece com 0.
  - Corpo malformado ou cartas não numéricas: 400, nunca 500.
  - Falha em `notify` não desfaz nem recusa a jogada.
- [ ] **Step 2:** `npx vitest run tests/handler.test.ts`: FAIL. Implementar. Todo comando roda em `tx` com `select ... for update` na mesa. `notify` só depois do commit. `view` atualiza a presença sem mudar `version`. Repetir: PASS.
- [ ] **Step 3:** `api/index.ts` usa `SUPABASE_DB_URL`, `GROUP_CODE` e avisa pelo endpoint de broadcast do Realtime no tópico `mesa:<id>` com `{ version }`. CORS com `*` (a autenticação é por token, sem cookies). `config.toml`: `verify_jwt = false` para `api`, porque a autenticação é própria.
- [ ] **Step 4:** `dev/server.ts`: porta 8787, PGlite em `.dev-data`, aplica a migração, `GROUP_CODE=dev`, `notify` vazio. Com `E2E=1`, usa banco em memória e aceita `POST /__dev/state` para gravar o estado de uma mesa. Essa rota existe somente neste arquivo.
- [ ] **Step 5:** `npm run dev:api` e um `register` por `curl`. Esperado: `ok: true`. Encerrar o servidor.
- [ ] **Step 6:** commit `feat: servidor do jogo`.

---

### Task 7: Página, entrada, sala e ranking

**Files:** Create `index.html`, `vercel.json` (todas as rotas para `index.html`), `src/main.tsx`, `src/App.tsx`, `src/api.ts`, `src/useTable.ts`, `src/styles.css`, `src/screens/{Entrada,Inicio,Sala,Ranking}.tsx`; Test `tests/api-client.test.ts`

**Interfaces — Consumes:** Tarefa 6. **Produces:**

```ts
call<T>(op: string, body?: object): Promise<T>            // lança ApiClientError { code, message }
useTable(tableId: string): {
  view: TableView | null; error: string | null; busy: boolean
  send: (cmd: TableCommand) => Promise<boolean>
}
```

Rotas: `/`, `/mesa/:id`, `/ranking`. Convite: `/mesa/<id>#g=<código>`. O fragmento preenche o código no cadastro e não vai para logs.

- [ ] **Step 1: Testes que falham** do cliente: `send` repete uma vez em erro de rede com o mesmo `requestId`; STALE_VERSION busca a visão e não repete a jogada; resposta com versão menor que a atual é ignorada; 401 apaga o login salvo.
- [ ] **Step 2:** implementar `api.ts` e `useTable.ts`. Busca a visão no aviso do Realtime (quando `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` existem), ao reconectar, ao voltar ao primeiro plano e a cada 10 s; sem Realtime, a cada 2 s. Testes: PASS.
- [ ] **Step 3:** ler a skill `frontend-design:frontend-design` e construir as telas. Entrada: cadastrar ou entrar, voltando à mesa do convite. Início: criar mesa, minhas mesas, ranking. Sala: 4 assentos em duplas, fila, quem está ausente, copiar convite; para o dono, tocar em dois nomes para trocar, sortear, chamar o próximo, iniciar. Ranking: posição, nome, vitórias, partidas, aproveitamento.
- [ ] **Step 4:** `npm run typecheck`, `npm test` e `npm run build` em paralelo. Esperado: sem erros.
- [ ] **Step 5:** commit `feat: entrada, sala e ranking`.

---

### Task 8: Tela da mesa

**Files:** Create `src/selection.ts`, `src/components/{Card,Hand,Meld,DiscardPile}.tsx`, `src/screens/{Mesa,ResumoRodada,FimPartida}.tsx`; Test `tests/selection.test.ts`

**Interfaces — Consumes:** `useTable`, `MatchView`, `wildSides`, `buildMeld`, `RULE_MESSAGES`. **Produces:**

```ts
interface Draft { selected: CardId[]; melds: { cards: CardId[]; side?: WildSide }[] }
toggle(d: Draft, c: CardId): Draft
stageMeld(d: Draft, side?: WildSide): Draft
draftPoints(d: Draft): number
reconcile(d: Draft, hand: CardId[]): Draft     // tira o que saiu da mão; desfaz jogo incompleto
sortHand(hand: CardId[]): CardId[]             // naipes S H C D, depois valor
```

- [ ] **Step 1: Testes que falham** das cinco funções. Em `reconcile`: carta que saiu some de `selected`, e um jogo preparado que perdeu carta é desfeito, com as restantes de volta à mão. Implementar: PASS.
- [ ] **Step 2: Mesa** conforme o esboço da seção 5 da spec. O jogador fica embaixo, o parceiro em cima; o espectador vê do assento 0.
  - Baixar envia direto. Se a dupla está vulnerável e não abriu, prepara vários jogos e mostra "45 de 75"; o botão libera em 75.
  - Tocar em jogo da própria dupla com cartas selecionadas aumenta o jogo. Quando `wildSides` tem 2 opções, perguntar "Curinga embaixo ou em cima?".
  - Lixo abre a lista completa; o botão "Pegar o lixo" fica dentro dela. Monte compra com um toque.
  - Botões desligados enquanto `busy`. Recusa mostra a frase de `RULE_MESSAGES`.
  - Mão por naipe em várias linhas, com sobreposição, sem rolagem horizontal; cada carta mantém ao menos 28 px tocáveis com 30 cartas em 360 px.
  - Curinga e canastra (LIMPA, SUJA, ÁS A ÁS) marcados com texto. Ausentes e vez visíveis. Menu: ranking, encerrar sem contar (com confirmação na própria página), regras.
- [ ] **Step 3:** resumo da rodada com `RoundScore` detalhado das duas duplas e "Próxima rodada"; fim de partida com vencedores e, havendo `draw`, animação do sorteio de até 4 s que respeita `prefers-reduced-motion`, seguida da sala com as novas duplas.
- [ ] **Step 4:** `npm run typecheck`, `npm test` e `npm run build` em paralelo. Esperado: sem erros.
- [ ] **Step 5:** commit `feat: tela da mesa`.

---

### Task 9: Teste no navegador

**Files:** Create `playwright.config.ts`, `e2e/partida.spec.ts`, `e2e/revezamento.spec.ts`, `e2e/helpers.ts`

- [ ] **Step 1:** Playwright inicia `dev/server.ts` com `E2E=1` e o Vite. Os dois arquivos rodam em paralelo, cada um com sua mesa.
- [ ] **Step 2: `partida.spec.ts`:** 5 contextos entram pelo convite; 4 jogam e 1 assiste. Cada jogador compra e descarta pela interface por 8 vezes; um recarrega a página e mantém a mão; o espectador não tem mão na tela nem cartas ocultas nas respostas de rede.
- [ ] **Step 3: `revezamento.spec.ts`:** com estado gravado a uma jogada do fim, a batida mostra o vencedor, o sorteio e as novas duplas, e o ranking sobe. Outro caso: estado com mão de 32 cartas em 360 × 740; todas visíveis sem rolagem horizontal e tocáveis; captura de tela.
- [ ] **Step 4:** `npm run e2e`. Esperado: PASS em cerca de 1 minuto. Olhar as capturas da mesa no celular e em 1280 px e corrigir o que estiver ruim.
- [ ] **Step 5:** commit `test: partida completa no navegador`.

---

### Task 10: Publicação

**Files:** Create `README.md`

- [ ] **Step 1: Parar e pedir autorização a Thiago** para criar o projeto no Supabase e o projeto na Vercel, dizendo nomes, organização e que serão gratuitos. Conferir os limites atuais do plano gratuito antes de afirmar.
- [ ] **Step 2:** aplicar `0001_init.sql`, gerar um `GROUP_CODE` aleatório de 16 caracteres, gravar como segredo e publicar a função `api`.
- [ ] **Step 3:** conferir os avisos de segurança do Supabase e que a chave pública não lê nenhuma tabela.
- [ ] **Step 4:** publicar a página na Vercel com `VITE_API_URL`, `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY`.
- [ ] **Step 5:** no endereço publicado, com contas de teste: cadastro, mesa, jogada, atualização em outra tela pelo Realtime. Apagar só as contas e mesas de teste criadas aqui.
- [ ] **Step 6:** README em português: jogar, convidar, rodar localmente, redefinir senha, reativar o banco pausado. Commit `docs: como usar e publicar`.
- [ ] **Step 7:** entregar a Thiago o link de convite para a primeira partida com o grupo.
