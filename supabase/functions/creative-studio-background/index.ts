// Separate, opt-in endpoint. Deploy only after quota SQL and secret configuration.
import {briefPrompt,formats,concepts} from '../../../src/lib/creativeStudio.mjs'
const base=Deno.env.get('SUPABASE_URL')||''
const defaultKey=(key:string)=>{try{return JSON.parse(Deno.env.get(key)||'{}').default}catch{return null}}
const pub=defaultKey('SUPABASE_PUBLISHABLE_KEYS')||Deno.env.get('SUPABASE_ANON_KEY')||''
const priv=defaultKey('SUPABASE_SECRET_KEYS')||Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||''
const allowed=(origin:string)=>/^https:\/\/skin-ai-traffic1(?:-[a-z0-9-]+-nutrialle-s-projects|-nutrialle-s-projects)?\.vercel\.app$/.test(origin)||/^http:\/\/(localhost|127\.0\.0\.1):(4173|5173)$/.test(origin)
Deno.serve(async req=>{
 const origin=req.headers.get('Origin')||'', headers=new Headers({'Cache-Control':'private, no-store','Vary':'Origin','Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info'})
 if(origin&&allowed(origin))headers.set('Access-Control-Allow-Origin',origin)
 const reply=(data:unknown,status=200)=>Response.json(data,{status,headers})
 if(origin&&!allowed(origin))return reply({error:'Origem não autorizada'},403)
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers})
 if(req.method!=='POST')return reply({error:'Método inválido'},405)
 try{
 const bearer=req.headers.get('Authorization')||''
 if(!bearer.startsWith('Bearer '))return reply({error:'Sessão inválida'},401)
 const auth=await fetch(new URL('/auth/v1/user',base),{headers:{apikey:pub,Authorization:bearer},signal:AbortSignal.timeout(8000)})
 if(!auth.ok)return reply({error:'Sessão inválida'},401)
 const user=await auth.json()
 const account=Deno.env.get('SKIN_CREATIVE_ACCOUNT_ID')
 if(!account||!user.id||user.app_metadata?.skin_report_account_id!==account)return reply({error:'Acesso não autorizado'},403)
 const key=Deno.env.get('OPENAI_API_KEY')
 if(Deno.env.get('SKIN_CREATIVE_AI_ENABLED')!=='true'||!key||!priv)return reply({error:'Geração por IA ainda não habilitada no servidor.'},503)
 const raw=await req.text()
 if(raw.length>4000)return reply({error:'Briefing excede o limite.'},400)
 const b=JSON.parse(raw)
 if(!b||!Object.hasOwn(formats,b.format)||!['topo','meio','fundo'].includes(b.stage)||!concepts.some(c=>c[0]===b.concept)||typeof b.direction!=='string'||b.direction.length>400)return reply({error:'Briefing inválido.'},400)
 const dbHeaders=new Headers({apikey:priv,'Content-Type':'application/json'})
 if(!priv.startsWith('sb_secret_'))dbHeaders.set('Authorization','Bearer '+priv)
 const quota=await fetch(new URL('/rest/v1/rpc/creative_studio_reserve',base),{method:'POST',headers:dbHeaders,body:JSON.stringify({p_account:account}),signal:AbortSignal.timeout(10000)})
 if(!quota.ok)return reply({error:'Controle de consumo indisponível; nenhuma imagem solicitada.'},503)
 if(await quota.json()!==true)return reply({error:'Limite diário de geração atingido.'},429)
 const res=await fetch('https://api.openai.com/v1/images/generations',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({model:Deno.env.get('SKIN_CREATIVE_IMAGE_MODEL')||'gpt-image-1.5',prompt:briefPrompt(b.concept,b.stage,b.direction),size:b.format==='1:1'?'1024x1024':'1024x1536',quality:'medium',n:1,output_format:'png'}),signal:AbortSignal.timeout(110000)})
 if(!res.ok){console.error('creative_generation_failure',res.status);return reply({error:'O serviço de geração não concluiu a imagem. Confira a configuração e créditos.'},502)}
 const out=await res.json()
 if(typeof out?.data?.[0]?.b64_json!=='string')return reply({error:'Resposta sem imagem.'},502)
 return reply({image:out.data[0].b64_json})
 }catch(e){console.error('creative_studio_failure',e instanceof Error?e.name:'error');return reply({error:'Não foi possível concluir a geração.'},503)}
})
