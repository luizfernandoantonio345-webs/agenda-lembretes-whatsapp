import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { App } from './App'
import { ApiError } from './lib/api'
import { ToastProvider } from './components/Toast'
import { aplicarTema } from './lib/prefs'
import './styles/tokens.css'
import './styles/app.css'

aplicarTema()

const qc = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: (n, e) => n < 2 && !(e instanceof ApiError && [401, 403, 404].includes(e.status)),
      refetchOnWindowFocus: true, // volta pro app = agenda atualizada
    },
  },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <App />
      </ToastProvider>
    </QueryClientProvider>
  </StrictMode>,
)
