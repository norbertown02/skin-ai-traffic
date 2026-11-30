import React, { useState } from 'react'
import { login, sendAccessLink, requestPasswordSetup, saveNewPassword } from '../api.js'

function loginError(error, mode) {
  switch (error?.code) {
    case 'over_email_send_rate_limit':
      return 'O limite de envio de e-mails foi atingido. Aguarde até uma hora antes de solicitar um novo link.'
    case 'over_request_rate_limit':
      return 'Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente de novo.'
    case 'invalid_credentials':
      return 'E-mail ou senha inválidos.'
    case 'otp_expired':
      return 'O link expirou ou já foi usado. Solicite um novo link.'
    case 'otp_disabled':
    case 'user_not_found':
      return 'Confira o e-mail autorizado para acessar o relatório.'
    default:
      if (error?.message?.includes('configurada')) return error.message
      return mode === 'link'
        ? 'Não foi possível enviar o link agora. Tente novamente em instantes.'
        : 'Não foi possível entrar agora. Tente novamente em instantes.'
  }
}

export default function Login({ onSuccess }) {
  const [email, setEmail] = useState('')
  const [mode, setMode] = useState('password')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function submit(e) {
    e.preventDefault()
    setLoading(true); setError(''); setNotice('')
    try {
      if (mode === 'password') {
        await login(email.trim(), password)
        onSuccess?.()
      } else if (mode === 'reset') {
        await requestPasswordSetup(email.trim())
        setNotice('Se o e-mail estiver autorizado, você receberá um link para criar ou redefinir sua senha.')
      } else {
        await sendAccessLink(email.trim())
        setNotice('Confira seu e-mail para abrir o link de acesso.')
      }
    } catch (error) {
      setError(loginError(error, mode))
    }
    finally { setLoading(false) }
  }

  return <div className="login-shell">
    <section className="login-visual">
      <div className="login-brand-row"><div className="brand-symbol large">SB</div><div><strong>Skin Beauty</strong><span>Performance Intelligence</span></div></div>
      <div className="login-copy"><span className="eyebrow light">GESTÃO DE PERFORMANCE</span><h1>No flow da sua performance.</h1><p>Uma leitura única da operação para conectar mídia, comportamento, vendas e decisões de crescimento sem perder a identidade da Skin.</p></div>
      <div className="login-feature-grid"><div><span>01</span><strong>Negócio</strong><p>Receita, pedidos, conversão, MER e eficiência comercial.</p></div><div><span>02</span><strong>Mídia</strong><p>Meta Ads, criativos, públicos, placements e desperdícios.</p></div><div><span>03</span><strong>Decisão</strong><p>Diagnósticos, evidências e próximos passos do Gestor IA.</p></div></div>
    </section>
    <section className="login-form-side">
      <form className="login-card" onSubmit={submit}>
        <span className="eyebrow">SKIN BEAUTY · ACESSO</span>
        <h2>Bem-vindo.</h2>
        <p>{mode === 'password' ? 'Entre com seu e-mail autorizado e sua senha.' : mode === 'reset' ? 'Informe seu e-mail para criar ou redefinir a senha.' : 'Solicite um link de acesso para seu e-mail autorizado.'}</p>
        <label>E-mail<input type="email" required value={email} onChange={e=>setEmail(e.target.value)} autoComplete="email" /></label>
        {mode === 'password' && <label>Senha<input type="password" required value={password} onChange={e=>setPassword(e.target.value)} autoComplete="current-password" /></label>}
        <button className="btn primary login-submit" disabled={loading}>{loading ? 'Aguarde…' : mode === 'password' ? 'Entrar' : mode === 'reset' ? 'Enviar link para criar senha' : 'Receber link de acesso'}</button>
        <button className="btn" type="button" onClick={()=>{setMode(mode === 'password' ? 'link' : 'password');setNotice('');setError('')}}>{mode === 'password' ? 'Entrar com link' : 'Entrar com senha'}</button>
        {mode !== 'reset' && <button className="btn" type="button" onClick={()=>{setMode('reset');setNotice('');setError('');setPassword('')}}>Criar ou redefinir senha</button>}
        {notice && <p role="status">{notice}</p>}
        {error && <div className="form-error" role="alert">{error}</div>}
      </form>
    </section>
  </div>
}

export function PasswordSetup({onDone,onCancel}) {
  const [password,setPassword]=useState('')
  const [confirmation,setConfirmation]=useState('')
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  async function submit(e){
    e.preventDefault();setError('')
    if(password.length<12||password!==confirmation){setError('Use pelo menos 12 caracteres e confirme a mesma senha.');return}
    setBusy(true)
    try{await saveNewPassword(password);setPassword('');setConfirmation('');onDone()}
    catch(e){setError(e?.code==='same_password'?'Escolha uma senha diferente da atual.':'Não foi possível salvar a senha. Verifique os requisitos ou solicite um novo link.')}
    finally{setBusy(false)}
  }
  return <div className="login-form-side" style={{minHeight:'100vh'}}><form className="login-card" onSubmit={submit}><span className="eyebrow">SKIN BEAUTY · ACESSO</span><h2>Crie sua senha</h2><p>Escolha uma senha exclusiva com pelo menos 12 caracteres.</p><label>Nova senha<input type="password" required minLength={12} autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)}/></label><label>Confirmar senha<input type="password" required minLength={12} autoComplete="new-password" value={confirmation} onChange={e=>setConfirmation(e.target.value)}/></label><button className="btn primary" disabled={busy}>{busy?'Salvando…':'Salvar senha e acessar'}</button><button className="btn" type="button" disabled={busy} onClick={onCancel}>Cancelar</button>{error&&<div className="form-error" role="alert">{error}</div>}</form></div>
}
