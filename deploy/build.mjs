// Junta a função num arquivo só, para copiar em volumes/functions/buraco/index.ts na VPS.
import { build } from 'rolldown'

await build({
  input: 'supabase/functions/buraco/index.ts',
  external: ['postgres'],
  output: {
    file: 'deploy/buraco/index.ts',
    format: 'esm',
    paths: { postgres: 'npm:postgres@4.3.0' },
    banner: '// @ts-nocheck\n// Gerado por "npm run build:vps". Não edite aqui.',
  },
})

const { readFileSync } = await import('node:fs')
const bundled = readFileSync('deploy/buraco/index.ts', 'utf8')
if (bundled.includes('RobÃ') || !bundled.includes('Robô')) {
  throw new Error('O arquivo da VPS não foi gerado em UTF-8 corretamente')
}

// Reaproveita o código apenas da cópia local já existente; nunca o escreve no Git.
const localPath = 'deploy/local/buraco/index.ts'
let code = process.env.BURACO_GROUP_CODE
if (!code) {
  const { existsSync } = await import('node:fs')
  if (existsSync(localPath)) {
    const old = readFileSync(localPath, 'utf8')
    const literal = old.match(/^\s*groupCode: ("(?:\\.|[^"\\])*"),\s*$/m)?.[1]
    if (!literal) throw new Error('Não consegui recuperar o código do grupo da cópia local')
    code = JSON.parse(literal)
  }
}
if (code) {
  const { mkdirSync, writeFileSync } = await import('node:fs')
  const source = bundled
  const ready = source.replace('env("BURACO_GROUP_CODE")', () => JSON.stringify(code))
  if (ready === source) throw new Error('Não achei onde colocar o código do grupo')
  mkdirSync('deploy/local/buraco', { recursive: true })
  writeFileSync(localPath, ready, 'utf8')
}
