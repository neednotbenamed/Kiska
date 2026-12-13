import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { Toaster } from '@/components/ui/sonner'
import { PaperGrainOverlay } from '@/components/kiska/motion/PaperGrainOverlay'
import HomePage from '@/pages/HomePage'
import NotFoundPage from '@/pages/NotFoundPage'
import TripWorkspacePage from '@/pages/TripWorkspacePage'

export default function App() {
  return (
    <BrowserRouter>
      <div className="relative min-h-[100dvh] bg-[#FAF9F6] text-[#141413]">
        <PaperGrainOverlay />
        <div className="relative z-10">
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/r/:code" element={<TripWorkspacePage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </div>
        <Toaster position="top-center" />
      </div>
    </BrowserRouter>
  )
}
