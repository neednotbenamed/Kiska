import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { Toaster } from '@/components/ui/sonner'
import HomePage from '@/pages/HomePage'
import TripWorkspacePage from '@/pages/TripWorkspacePage'
import NotFoundPage from '@/pages/NotFoundPage'

export default function App() {
  return (
    <BrowserRouter>
      <div className="min-h-[100dvh] bg-[#FAF9F6] text-[#141413]">
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/r/:code" element={<TripWorkspacePage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
        <Toaster position="bottom-right" />
      </div>
    </BrowserRouter>
  )
}
