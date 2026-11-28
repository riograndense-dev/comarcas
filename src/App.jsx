import { Navigate, Route, Routes } from 'react-router-dom'
import Layout from './components/Layout'
import { Loading } from './components/ui'
import Login from './routes/Login'
import MarcasComissao from './routes/MarcasComissao'
import Metas from './routes/Metas'
import Painel from './routes/Painel'
import Produtos from './routes/Produtos'
import VendedorComissao from './routes/VendedorComissao'
import WhatsApp from './routes/WhatsApp'
import { useAuth } from './services/auth.jsx'

function Protected({ children }) {
  const { user, booting } = useAuth()
  if (booting) return <Loading label="Verificando sessão…" />
  return user ? children : <Navigate to="/login" replace />
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<Protected><Layout /></Protected>}>
        <Route index element={<Painel />} />
        <Route path="vendedores/:codusur" element={<VendedorComissao />} />
        <Route path="metas" element={<Metas />} />
        <Route path="marcas" element={<MarcasComissao />} />
        <Route path="produtos" element={<Produtos />} />
        <Route path="whatsapp" element={<WhatsApp />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
