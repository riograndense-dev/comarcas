import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../services/auth.jsx'

export default function Login() {
  const { user, login } = useAuth()
  const [usuario, setUsuario] = useState('')
  const [senha, setSenha] = useState('')
  const [erro, setErro] = useState('')
  const [busy, setBusy] = useState(false)

  if (user) return <Navigate to="/" replace />

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setErro('')
    try {
      await login(usuario.trim(), senha)
    } catch (err) {
      setErro(err.status === 401 ? 'Usuário ou senha inválidos.' : err.message)
    } finally {
      setBusy(false)
    }
  }

  const field = 'mt-1 w-full rounded-lg border border-grafite/20 bg-white px-3 py-2'
  return (
    <div className="flex min-h-screen flex-col">
      <div className="h-1.5 bg-faixa-tricolor" aria-hidden />
      <div className="flex flex-1 items-center justify-center px-4">
        <form onSubmit={submit} className="w-full max-w-sm rounded-xl2 bg-white/80 p-6 shadow-card ring-1 ring-grafite/5">
          <h1 className="font-display text-3xl font-semibold text-campeiro-900">Comarca</h1>
          <p className="mb-5 text-sm text-grafite-card/80">Distribuidora Riograndense · comissão e metas por marca</p>
          <label className="block text-sm font-medium">
            Usuário
            <input className={field} value={usuario} onChange={(e) => setUsuario(e.target.value)} autoComplete="username" required autoFocus />
          </label>
          <label className="mt-3 block text-sm font-medium">
            Senha
            <input type="password" className={field} value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="current-password" required />
          </label>
          {erro && <p role="alert" className="mt-3 text-sm text-pampa-600">{erro}</p>}
          <button disabled={busy} className="mt-5 w-full rounded-lg bg-campeiro-600 py-2.5 font-semibold text-marfim hover:bg-campeiro-700 disabled:opacity-60">
            {busy ? 'Entrando…' : 'Entrar'}
          </button>
        </form>
      </div>
    </div>
  )
}
