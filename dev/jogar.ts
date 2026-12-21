// Liga o servidor e a página juntos. Ctrl+C desliga os dois.
import { type ChildProcess, spawn } from 'node:child_process'

const children: ChildProcess[] = []
let stopping = false
function stop(code: number) {
  if (stopping) return
  stopping = true
  for (const child of children) child.kill()
  process.exitCode = code
}
for (const args of [['dev/server.ts'], ['node_modules/vite/bin/vite.js', '--port', '5173', '--strictPort', '--bypass-lock']]) {
  const child = spawn(process.execPath, args, { stdio: 'inherit' })
  child.on('exit', (code) => {
    if (!stopping) console.error('\nUma das partes do jogo parou. Desligando a outra; veja a mensagem acima.')
    stop(code ?? 1)
  })
  children.push(child)
}
process.on('SIGINT', () => stop(0))
process.on('SIGTERM', () => stop(0))
