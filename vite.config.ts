import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { getChainMeta } from '@spicenet-io/spiceflow-core'
import rpc from './src/flow/rpc.json'

// Replace provider-specific fallback URLs even when the SDK uses our public RPC overrides.
function publicEndpoints(source: string) {
  for (const [id, url] of Object.entries(rpc)) {
    const fallback = getChainMeta(Number(id))?.rpcUrl
    if (fallback) source = source.replaceAll(fallback, url)
  }
  if (/\.alchemy\.com\/v2\/[\w-]{10}/.test(source)) throw new Error('Unexpected private RPC in Flow bundle')
  return source
}

export default defineConfig({
  plugins: [react(), {
    name: 'public-flow-endpoints',
    enforce: 'pre',
    transform(code, id) {
      if (id.includes('/spiceflow-core/dist/')) return publicEndpoints(code)
    },
  }],
  optimizeDeps: { exclude: ['@spicenet-io/spiceflow-core', '@spicenet-io/spiceflow-ui'] },
  build: {
    chunkSizeWarningLimit: 2500,
  },
})
