import { fileURLToPath } from 'node:url'
import { mergeConfig } from 'vite'
import site from '../vite.config'

// The site as it ships, with Clerk swapped for the stand-in.
export default mergeConfig(site, {
  resolve: { alias: { '@clerk/react': fileURLToPath(new URL('./clerk-stub.tsx', import.meta.url)) } },
})
