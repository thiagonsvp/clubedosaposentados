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

// Com o código do grupo informado, gera também uma cópia pronta para enviar, fora do Git.
const code = process.env.BURACO_GROUP_CODE
if (code) {
  const { mkdirSync, readFileSync, writeFileSync } = await import('node:fs')
  const source = readFileSync('deploy/buraco/index.ts', 'utf8')
  const ready = source.replace('env("BURACO_GROUP_CODE")', () => JSON.stringify(code))
  if (ready === source) throw new Error('Não achei onde colocar o código do grupo')
  mkdirSync('deploy/local/buraco', { recursive: true })
  writeFileSync('deploy/local/buraco/index.ts', ready)
}
