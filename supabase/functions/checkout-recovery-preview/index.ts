const SHOP='9a70ec-cf.myshopify.com'
const ACCOUNT='2985215308420830'
const BASE=Deno.env.get('SUPABASE_URL')!
function publicKey(){try{return JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS')||'{}').default||Deno.env.get('SUPABASE_ANON_KEY')}catch{return Deno.env.get('SUPABASE_ANON_KEY')}}
const allowedOrigin=(s:string)=>/^https:\/\/skin-ai-traffic1(?:-[a-z0-9-]+-nutrialle-s-projects|-nutrialle-s-projects)?\.vercel\.app$/.test(s)
const query=`query Recovery($after:String,$filter:String!){abandonedCheckouts(first:100,after:$after,query:$filter,reverse:true){pageInfo{hasNextPage endCursor} nodes{id name createdAt completedAt abandonedCheckoutUrl totalPriceSet{shopMoney{amount currencyCode}} customer{firstName lastName defaultPhoneNumber{phoneNumber whatsAppMarketingConsent{state}} defaultAddress{phone}} shippingAddress{firstName lastName phone} billingAddress{phone}}}}`
const day=(s:string)=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&!Number.isNaN(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s
const phone=(s:unknown)=>{const d=String(s||'').replace(/\D/g,'');return /^55[1-9][0-9][0-9]{8,9}$/.test(d)?d:/^[1-9][0-9][0-9]{8,9}$/.test(d)?'55'+d:null}
function safeLink(value:string){try{const u=new URL(value);return u.protocol==='https:'&&[SHOP,'skinbeautycosmeticos.com.br','www.skinbeautycosmeticos.com.br','skinbeautydc.com.br','www.skinbeautydc.com.br'].includes(u.hostname)&&u.pathname.includes('/checkouts/')&&u.pathname.endsWith('/recover')?u.href:null}catch{return null}}
Deno.serve(async req=>{
 const origin=req.headers.get('origin')||''
 const headers=new Headers({'Cache-Control':'private, no-store','Vary':'Origin','Access-Control-Allow-Methods':'GET, OPTIONS','Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info'})
 if(origin&&allowedOrigin(origin))headers.set('Access-Control-Allow-Origin',origin)
 const reply=(data:unknown,status=200)=>Response.json(data,{status,headers})
 if(origin&&!allowedOrigin(origin))return reply({error:'Origem não autorizada'},403)
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers})
 if(req.method!=='GET')return reply({error:'Somente consulta; disparos desativados'},405)
 try{
  const authorization=req.headers.get('authorization')||''
  if(!authorization.startsWith('Bearer '))return reply({error:'unauthorized'},401)
  const auth=await fetch(BASE+'/auth/v1/user',{headers:{apikey:publicKey()||'',Authorization:authorization},signal:AbortSignal.timeout(8000)})
  if(!auth.ok)return reply({error:'unauthorized'},401)
  const user=await auth.json()
  if(!user.id||user.app_metadata?.skin_report_account_id!==ACCOUNT)return reply({error:'Acesso não autorizado'},403)
  const params=new URL(req.url).searchParams
  const start=params.get('since')||'',end=params.get('until')||''
  if(!day(start)||!day(end)||start>end||Date.parse(end)-Date.parse(start)>90*86400000)return reply({error:'Selecione um intervalo de até 91 dias'},400)
  const from=new Date(start+'T00:00:00-03:00').toISOString()
  const to=new Date(Date.parse(end+'T00:00:00-03:00')+86400000).toISOString()
  const client_id=Deno.env.get('SHOPIFY_CLIENT_ID')?.trim(),client_secret=Deno.env.get('SHOPIFY_CLIENT_SECRET')?.trim()
  if(!client_id||!client_secret)return reply({error:'Credenciais Shopify não configuradas no servidor'},503)
  const tokenResponse=await fetch('https://'+SHOP+'/admin/oauth/access_token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id,client_secret,grant_type:'client_credentials'}),signal:AbortSignal.timeout(12000)})
  if(!tokenResponse.ok)return reply({error:'Falha na autenticação Shopify ('+tokenResponse.status+')'},502)
  const token=await tokenResponse.json()
  if(!token.access_token)return reply({error:'A Shopify não retornou token de acesso'},502)
  const scopeResponse=await fetch('https://'+SHOP+'/admin/api/2026-10/graphql.json',{
   method:'POST',headers:{'Content-Type':'application/json','X-Shopify-Access-Token':token.access_token},
   body:JSON.stringify({query:'query { currentAppInstallation { accessScopes { handle } } }'}),
   signal:AbortSignal.timeout(12000)
  })
  const scopePayload=await scopeResponse.json().catch(()=>null)
  const granted=scopePayload?.data?.currentAppInstallation?.accessScopes
  if(!scopeResponse.ok||scopePayload?.errors?.length||!Array.isArray(granted))return reply({error:'Não foi possível validar as permissões efetivas da Shopify'},502)
  const scopes=new Set(granted.map((s:{handle:string})=>s.handle))
  if(!scopes.has('read_orders')&&!scopes.has('write_orders'))return reply({error:'A instalação Shopify não possui a permissão read_orders'},503)
  let after=null,complete=false
  const rows=[]
  for(let i=0;i<10;i++){
   const response=await fetch('https://'+SHOP+'/admin/api/2026-10/graphql.json',{method:'POST',headers:{'Content-Type':'application/json','X-Shopify-Access-Token':token.access_token},body:JSON.stringify({query,variables:{after,filter:'created_at:>='+from+' created_at:<'+to+' recovery_state:not_recovered'}}),signal:AbortSignal.timeout(15000)})
   const payload=await response.json().catch(()=>null)
   const page=payload?.data?.abandonedCheckouts
   if(!response.ok||payload?.errors?.length||!Array.isArray(page?.nodes))return reply({error:'A Shopify não liberou a consulta completa. Verifique permissões de pedidos e dados protegidos de clientes.'},502)
   for(const x of page.nodes){
    if(x.completedAt||x.createdAt<from||x.createdAt>=to)continue
    const customerPhone=phone(x.customer?.defaultPhoneNumber?.phoneNumber)
    const p=customerPhone||phone(x.shippingAddress?.phone)||phone(x.billingAddress?.phone)||phone(x.customer?.defaultAddress?.phone)
    const consent=x.customer?.defaultPhoneNumber?.whatsAppMarketingConsent?.state||'UNKNOWN'
    const url=safeLink(x.abandonedCheckoutUrl)
    const name=[x.customer?.firstName||x.shippingAddress?.firstName,x.customer?.lastName||x.shippingAddress?.lastName].filter(Boolean).join(' ')||'Cliente'
    rows.push({id:x.id,checkout:x.name,name,createdAt:x.createdAt,phone:p,consent,eligible:!!(p&&customerPhone===p&&consent==='SUBSCRIBED'&&url),url:consent==='SUBSCRIBED'&&p&&customerPhone===p?url:null,amount:Number(x.totalPriceSet?.shopMoney?.amount||0),currency:x.totalPriceSet?.shopMoney?.currencyCode})
   }
   if(!page.pageInfo?.hasNextPage){complete=true;break}
   after=page.pageInfo.endCursor
   if(!after)break
  }
  if(!complete)return reply({error:'Consulta excedeu o limite; reduza o período'},422)
  return reply({rows,asOf:new Date().toISOString(),sendingEnabled:false})
 }catch{return reply({error:'Falha na consulta de recuperação. Tente novamente.'},503)}
})
