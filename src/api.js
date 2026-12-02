import { createClient } from '@supabase/supabase-js'

const projectUrl = import.meta.env.VITE_SUPABASE_URL
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
export const recoveryFromUrl = new URLSearchParams(window.location.hash.slice(1)).get('type') === 'recovery'
const auth = projectUrl && publishableKey ? createClient(projectUrl, publishableKey).auth : null
const reportName = import.meta.env.VITE_TRAFFIC_REPORT_FUNCTION || (import.meta.env.MODE === 'p0-preview' ? 'traffic-report-v2-preview' : 'traffic-report')
const workspaceName = import.meta.env.VITE_TRAFFIC_WORKSPACE_FUNCTION || (import.meta.env.MODE === 'p0-preview' ? 'traffic-workspace-v2-preview' : 'traffic-workspace')
export const endpoints = {
  report: projectUrl ? projectUrl + '/functions/v1/' + reportName : '',
  workspace: projectUrl ? projectUrl + '/functions/v1/' + workspaceName : '',
}

function requireAuth() {
  if (!auth) throw new Error('A conexão do relatório ainda precisa ser configurada.')
  return auth
}

export function subscribeSession(callback) {
  if (!auth) {
    callback(null)
    return () => {}
  }
  const { data: { subscription } } = auth.onAuthStateChange((event, session) => callback(session, event))
  return () => subscription.unsubscribe()
}

export async function clearSession() {
  await auth?.signOut({ scope: 'local' })
}

export async function login(email, password) {
  const { error } = await requireAuth().signInWithPassword({ email, password })
  if (error) throw error
}

export async function sendAccessLink(email) {
  const { error } = await requireAuth().signInWithOtp({
    email,
    options: { shouldCreateUser: false, emailRedirectTo: window.location.origin },
  })
  if (error) throw error
}

export async function requestPasswordSetup(email) {
  const { error } = await requireAuth().resetPasswordForEmail(email, { redirectTo: window.location.origin })
  if (error) throw error
}

export async function saveNewPassword(password) {
  const { error } = await requireAuth().updateUser({ password })
  if (error) throw error
}

export async function loadCoreData(params = {}, signal) {
  const { data: { session } } = await requireAuth().getSession()
  if (!session?.access_token) throw new Error('no-session')
  const url = new URL(endpoints.report)
  url.search = new URLSearchParams(params)
  const response = await fetch(url, {
    headers: { apikey: publishableKey, Authorization: 'Bearer ' + session.access_token },
    cache: 'no-store',
    signal,
  })
  const result = await response.json().catch(() => null)
  if (response.status === 401) throw new Error('unauthorized')
  if (!response.ok) throw new Error(result?.error || 'Não foi possível carregar o relatório.')
  return result
}

export async function workspaceRequest(action, payload, signal) {
  const { data: { session } } = await requireAuth().getSession()
  if (!session?.access_token) throw new Error('no-session')
  const response = await fetch(endpoints.workspace, {
    method: action ? 'POST':'GET', cache:'no-store', signal,
    headers:{apikey:publishableKey, Authorization:'Bearer '+session.access_token, 'Content-Type':'application/json'},
    body:action?JSON.stringify({action,...payload}):undefined,
  })
  const data=await response.json().catch(()=>null)
  if(response.status===401) throw new Error('unauthorized')
  if(!response.ok) throw new Error(data?.error||'Não foi possível carregar o espaço de trabalho.')
  return data
}

export async function creativeBackgroundRequest(payload) {
  const { data: { session } } = await requireAuth().getSession()
  if (!session?.access_token) throw new Error('Sessão expirada.')
  const res=await fetch(projectUrl+'/functions/v1/creative-studio-background',{
    method:'POST',headers:{apikey:publishableKey,Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},
    body:JSON.stringify(payload)
  })
  const data=await res.json().catch(()=>null)
  if(!res.ok||!data?.image) throw new Error(data?.error||'Geração por IA ainda não habilitada no servidor.')
  return data
}
