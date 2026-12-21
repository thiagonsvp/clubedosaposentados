# Buraco online

Buraco aberto em duplas, no navegador, com espectadores, revezamento e ranking.
As regras completas estão em [docs/superpowers/specs](docs/superpowers/specs/2026-12-21-buraco-online-design.md) e, durante a partida, em Menu > Regras da mesa.

## Jogar

1. Quem organiza entra, toca em **Criar mesa** e depois em **Convidar amigos**.
2. Cada pessoa abre o link e escolhe um nome e uma senha. O código do grupo já vem no link.
3. Com quatro pessoas presentes, o dono da mesa toca em **Começar partida**. Quem sobra assiste e entra no lugar da dupla derrotada.

## Rodar no computador

Precisa do Node 24.

```bash
npm install
npm run jogar     # depois abra http://localhost:5173/#g=dev
```

O banco local fica em `.dev-data/`. Para recomeçar do zero, apague `.dev-data/db`.

## Testar

```bash
npm test          # regras, mesa, servidor e 300 partidas simuladas
npm run typecheck
npm run e2e       # cinco pessoas no Chrome
```

## Senha esquecida

Com o endereço de conexão do banco (Supabase > Connect), no PowerShell:

```powershell
$env:DATABASE_URL = "postgresql://..."
node scripts/redefinir-senha.ts "Nome" "nova senha"
```

A pessoa sai de todos os aparelhos e entra de novo com a senha nova.

## Se o jogo parar de responder

No plano gratuito, o Supabase pode pausar o banco depois de um tempo sem uso. Abra o projeto no painel do Supabase e toque em **Restore**. Mesas e ranking continuam lá.

## Como é feito

- `supabase/functions/_shared/game`: regras, sem rede nem banco.
- `supabase/functions/_shared/table`: sala, fila e sorteio.
- `supabase/functions/_shared/server`: contas, banco e o que cada pessoa pode ver.
- `supabase/functions/buraco`: publica isso como Edge Function. `npm run build:vps` gera o arquivo único `deploy/buraco/index.ts` para o Supabase da VPS.
- `src`: as telas.
