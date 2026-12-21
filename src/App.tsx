import { useSyncExternalStore } from 'react'
import { Route, Switch } from 'wouter'
import { getSession, onSessionChange } from './api.ts'
import { Entrada } from './screens/Entrada.tsx'
import { Inicio } from './screens/Inicio.tsx'
import { MesaRoute } from './screens/MesaRoute.tsx'
import { Ranking } from './screens/Ranking.tsx'

export function App() {
  const session = useSyncExternalStore(onSessionChange, getSession)
  // A rota continua a mesma: quem veio por convite cai na mesa logo depois de entrar.
  if (!session) return <Entrada />
  return (
    <Switch>
      <Route path="/mesa/:id">{({ id }) => <MesaRoute key={id} id={id} me={session.playerId} />}</Route>
      <Route path="/ranking"><Ranking me={session.playerId} /></Route>
      <Route><Inicio session={session} /></Route>
    </Switch>
  )
}
