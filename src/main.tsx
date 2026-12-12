import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { ConvexProvider, ConvexReactClient } from 'convex/react'
import { MissingConvexConfig } from '@/components/kiska/layout/MissingConvexConfig'
import './index.css'
import App from './App'

const convexUrl = import.meta.env.VITE_CONVEX_URL as string | undefined
const convexClient =
  convexUrl && convexUrl.trim().length > 0
    ? new ConvexReactClient(convexUrl.trim())
    : null

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {convexClient ? (
      <ConvexProvider client={convexClient}>
        <App />
      </ConvexProvider>
    ) : (
      <MissingConvexConfig />
    )}
  </StrictMode>,
)
