import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'url'
import path from 'path'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Vite cherche .env dans son propre dossier (apps/client/) par défaut.
  // On le redirige vers la racine du monorepo où vit le vrai .env.
  envDir: path.resolve(__dirname, '../../'),
  server: {
    host: '0.0.0.0', // écoute sur toutes les interfaces → accessible depuis le réseau local
    port: 5173,
  },
})
