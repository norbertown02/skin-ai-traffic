const SHOP='9a70ec-cf.myshopify.com',ACCOUNT='2985215308420830',BASE=Deno.env.get('SUPABASE_URL')!
const env=(k:string)=>{try{return JSON.parse(Deno.env.get(k)||'{}').default}catch{return null}}
const PUB=env('SUPABASE_PUBLISHABLE_KEYS')||Deno.env.get('SUPABASE_ANON_KEY'),SERVICE=env('SUPABASE_SECRET_KEYS')||Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
const originOK=(o:string)=>/^https:\/\/skin-beauty-intelligence(?:-[a-z0-9]+-nutrialle-s-projects|-nutrialle-s-projects)?\.vercel\.app$/.test(o)
const num=(v:any)=>Number.isFinite(Number(v))?Number(v):0
const txt=(v:any,n=250)=>String(v??'').slice(0,n)
const days=(v:any,def:number)=>Math.round(Math.max(7,Math.min(365,num(v)||def)))
const date=(s:any)=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s
const localDay=(d:any)=>new Date(Date.parse(d)-3*3600000).toISOString().slice(0,10)
const diff=(a:string,b:string)=>Math.round((Date.parse(a)-Date.parse(b))/86400000)
const plus=(d:string,n:number)=>new Date(Date.parse(d)+n*86400000).toISOString().slice(0,10)
const segments=['Prospecto','Novo cliente','Ativo','Recompra próxima','Em risco','Inativo','Histórico insuficiente']
function clean(s:any){return {defaultCycle:days(s?.defaultCycle,60),kitCycle:days(s?.kitCycle,90),inactiveDays:days(s?.inactiveDays,120),vipOrders:Math.max(2,Math.min(50,Math.round(num(s?.vipOrders)||3))),vipValue:Math.max(1,Math.min(100000,num(s?.vipValue)||500)),cycles:(Array.isArray(s?.cycles)?s.cycles:[]).slice(0,200).map((c:any)=>({sku:txt(c.sku,150),days:days(c.days,60)})).filter((c:any)=>c.sku),drafts:(Array.isArray(s?.drafts)?s.drafts:[]).slice(0,200).map((d:any)=>({id:txt(d.id,80),date:date(d.date)?d.date:'',title:txt(d.title),segment:[...segments,'VIP','Todos inscritos','Uma compra'].includes(d.segment)?d.segment:'Todos inscritos',subject:txt(d.subject,180),preheader:txt(d.preheader,200),body:txt(d.body,12000),cta:txt(d.cta,100),url:txt(d.url,700),status:['Rascunho','Em revisão','Aprovado'].includes(d.status)?d.status:'Rascunho',theme:txt(d.theme,100)})),notes:(Array.isArray(s?.notes)?s.notes:[]).slice(0,500).map((n:any)=>({customer:txt(n.customer,80),id:txt(n.id,80),date:date(n.date)?n.date:'',text:txt(n.text,1000)})).filter((n:any)=>n.customer&&n.text)}}
function headers(extra:any={}){const h=new Headers({apikey:SERVICE||'',...extra});if(SERVICE&&!SERVICE.startsWith('sb_secret_'))h.set('Authorization','Bearer '+SERVICE);return h}
async function read(table:string,params:any){const out:any[]=[];for(let i=0;i<50000;i+=1000){const u=new URL(BASE+'/rest/v1/'+table);for(const [k,v] of Object.entries(params))u.searchParams.set(k,String(v));const r=await fetch(u,{headers:headers({'Range-Unit':'items',Range:i+'-'+(i+999)}),signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error('db_'+table+'_'+r.status);const a=await r.json();out.push(...a);if(a.length<1000)return out}throw Error('limite_de_registros')}
async function hash(id:string){const d=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(SHOP+'|'+id));return [...new Uint8Array(d)].map(v=>v.toString(16).padStart(2,'0')).join('')}
async function contacts(){
 const id=Deno.env.get('SHOPIFY_CLIENT_ID')?.trim(),secret=Deno.env.get('SHOPIFY_CLIENT_SECRET')?.trim();if(!id||!secret)throw Error('credenciais_shopify')
 const r=await fetch('https://'+SHOP+'/admin/oauth/access_token',{method:'POST',redirect:'error',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:id,client_secret:secret,grant_type:'client_credentials'}),signal:AbortSignal.timeout(12000)})
 const t=await r.json().catch(()=>null);if(!r.ok||!t?.access_token)throw Error('autenticacao_shopify')
 const all:any[]=[];let after=null
 for(let i=0;i<40;i++){
 const res=await fetch('https://'+SHOP+'/admin/api/2026-10/graphql.json',{method:'POST',headers:{'Content-Type':'application/json','X-Shopify-Access-Token':t.access_token},body:JSON.stringify({query:'query CRM($after:String){customers(first:100,after:$after,sortKey:ID){pageInfo{hasNextPage endCursor} nodes{id firstName lastName numberOfOrders defaultEmailAddress{marketingState} defaultPhoneNumber{whatsAppMarketingConsent{state}}}}}',variables:{after}}),signal:AbortSignal.timeout(10000)})
 const j=await res.json().catch(()=>null),page=j?.data?.customers;if(!res.ok||j?.errors?.length||!Array.isArray(page?.nodes))throw Error('shopify_clientes_permissoes')
 all.push(...await Promise.all(page.nodes.map(async(c:any)=>({key:await hash(c.id),name:[c.firstName,c.lastName].filter(Boolean).join(' ')||'Contato sem nome',orders:num(c.numberOfOrders),consent:c.defaultEmailAddress?.marketingState||'UNKNOWN',whatsappConsent:c.defaultPhoneNumber?.whatsAppMarketingConsent?.state||'UNKNOWN'}))))
 if(!page.pageInfo.hasNextPage)return all
 after=page.pageInfo.endCursor;if(!after)throw Error('shopify_paginacao')
 }throw Error('shopify_limite_contatos')
}
Deno.serve(async req=>{
 const o=req.headers.get('origin')||'',h=new Headers({'Cache-Control':'private, no-store','Vary':'Origin','Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info'})
 if(o&&originOK(o))h.set('Access-Control-Allow-Origin',o)
 const reply=(v:any,s=200)=>Response.json(v,{status:s,headers:h})
 if(o&&!originOK(o))return reply({error:'Origem não autorizada'},403)
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:h})
 if(!['GET','POST'].includes(req.method))return reply({error:'Método inválido'},405)
 try{
 const a=req.headers.get('authorization')||'';if(!a.startsWith('Bearer '))return reply({error:'Sessão necessária'},401)
 const u=await fetch(BASE+'/auth/v1/user',{headers:{apikey:PUB||'',Authorization:a},signal:AbortSignal.timeout(8000)});if(!u.ok)return reply({error:'Sessão inválida'},401)
 const user=await u.json();if(!user.id||user.app_metadata?.skin_report_account_id!==ACCOUNT)return reply({error:'Acesso não autorizado'},403)
 if(!SERVICE)return reply({error:'Serviço indisponível'},503)
 if(req.method==='POST'){
 const raw=await req.text();if(raw.length>500000)return reply({error:'Limite excedido'},413)
 const settings=clean(JSON.parse(raw));const r=await fetch(BASE+'/rest/v1/skin_crm_workspace?on_conflict=account_id',{method:'POST',headers:headers({'Content-Type':'application/json',Prefer:'resolution=merge-duplicates,return=minimal'}),body:JSON.stringify({account_id:ACCOUNT,settings,updated_by:user.id,updated_at:new Date().toISOString()}),signal:AbortSignal.timeout(10000)})
 if(!r.ok)throw Error('salvar_crm');return reply({settings})
 }
 const [orderRows,itemRows,work]=await Promise.all([read('shopify_orders',{shop_domain:'eq.'+SHOP,select:'id,customer_key,processed_at,total_amount,currency,cancelled_at,financial_status,utm_source,source_name',order:'processed_at.asc,id.asc'}),read('shopify_order_items',{shop_domain:'eq.'+SHOP,select:'order_id,sku,title,current_quantity,quantity,total_amount',order:'order_id.asc,id.asc'}),read('skin_crm_workspace',{account_id:'eq.'+ACCOUNT,select:'settings,updated_at'})])
 const settings=clean(work[0]?.settings||{}),today=localDay(new Date().toISOString())
 const orders=orderRows.filter(o=>o.customer_key&&!o.cancelled_at&&o.currency==='BRL'&&['paid','partially_refunded'].includes(String(o.financial_status||'').toLowerCase()))
 const itemMap=new Map<string,any[]>(),byCustomer=new Map<string,any[]>(),productMap=new Map<string,string>()
 for(const i of itemRows){if(num(i.current_quantity??i.quantity)<=0)continue;const sku=i.sku||i.title||'Sem SKU';const a=itemMap.get(i.order_id)||[];a.push({sku,title:i.title||sku,quantity:num(i.current_quantity??i.quantity),value:num(i.total_amount)});itemMap.set(i.order_id,a)}
 for(const o of orders){const a=byCustomer.get(o.customer_key)||[];a.push({date:localDay(o.processed_at),value:num(o.total_amount),source:o.utm_source||o.source_name||'Sem origem',items:itemMap.get(o.id)||[]});byCustomer.set(o.customer_key,a);for(const i of itemMap.get(o.id)||[])productMap.set(i.sku,i.title)}
 let live:any[]=[],contactError=null
 try{live=await contacts()}catch(e){contactError=e instanceof Error?e.message:'shopify_indisponivel'}
 const map=new Map(live.map(c=>[c.key,c])),keys=new Set([...byCustomer.keys(),...map.keys()])
 const cycles=new Map(settings.cycles.map((x:any)=>[x.sku,x.days]))
 const clients=[...keys].map(key=>{
 const hist=byCustomer.get(key)||[],contact=map.get(key),last=hist.at(-1),first=hist[0],n=hist.length,total=hist.reduce((s,o)=>s+o.value,0)
 const lastProducts=new Map<string,any>()
 for(const o of hist)for(const i of o.items)lastProducts.set(i.sku,{...i,date:o.date})
 const due=[...lastProducts.values()].map(i=>{const cycle=Number(cycles.get(i.sku))||(/kit|combo/i.test(i.title)?settings.kitCycle:settings.defaultCycle);return {...i,cycle,due:plus(i.date,cycle)}}).sort((a,b)=>Math.abs(diff(a.due,today))-Math.abs(diff(b.due,today)))
 const next=due[0]||null,age=last?diff(today,last.date):null,delta=next?diff(next.due,today):null
 let segment='Histórico insuficiente'
 if(n===0&&contact?.orders===0)segment='Prospecto'
 else if(age!==null){if(age>=settings.inactiveDays)segment='Inativo';else if(delta!==null&&delta< -15)segment='Em risco';else if(delta!==null&&delta<=10)segment='Recompra próxima';else if(n===1&&age<=30)segment='Novo cliente';else segment='Ativo'}
 return {key,name:contact?.name||'Cliente '+key.slice(0,8).toUpperCase(),consent:contact?.consent||'UNKNOWN',whatsappConsent:contact?.whatsappConsent||'UNKNOWN',shopifyOrders:contact?.orders??null,segment,vip:n>=settings.vipOrders||total>=settings.vipValue,orders:n,total,age,last:last?.date||null,first:first?.date||null,next,products:due,history:hist.slice().reverse(),source:first?.source||null}
 }).sort((a,b)=>(b.total-a.total))
 return reply({asOf:today,contactsComplete:!contactError,contactError,customers:clients,products:[...productMap.entries()].map(([sku,title])=>({sku,title})),settings,historyFrom:orders[0]?localDay(orders[0].processed_at):null,historyThrough:orders.at(-1)?localDay(orders.at(-1).processed_at):null,sendingEnabled:false})
 }catch{return reply({error:'Não foi possível carregar ou salvar o CRM. Tente novamente.'},503)}
})