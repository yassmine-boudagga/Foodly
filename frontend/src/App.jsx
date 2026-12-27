import { BrowserRouter } from 'react-router-dom'
import AppRoutes from './app/AppRoutes'
import { ToastProvider } from './components/ui/Toast'

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AppRoutes />
      </ToastProvider>
    </BrowserRouter>
  )
}
