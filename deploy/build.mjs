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
