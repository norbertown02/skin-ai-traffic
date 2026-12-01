const SHOP='9a70ec-cf.myshopify.com',ACCOUNT='2985215308420830',BASE=Deno.env.get('SUPABASE_URL')!
const env=(k:string)=>{try{return JSON.parse(Deno.env.get(k)||'{}').default}catch{return null}}
const PUB=env('SUPABASE_PUBLISHABLE_KEYS')||Deno.env.get('SUPABASE_ANON_KEY'),SERVICE=env('SUPABASE_SECRET_KEYS')||Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
const allow=(o:string)=>/^https:\/\/skin-beauty-intelligence(?:-[a-z0-9]+-nutrialle-s-projects|-nutrialle-s-projects)?\.vercel\.app$/.test(o)
const txt=(v:any,n=200)=>String(v??'').slice(0,n)
const date=(v:any)=>/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v?v:''
const color=(v:any,f:string)=>/^#[0-9a-f]{6}$/i.test(v)?v:f
const link=(v:any)=>{try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password?u.href.slice(0,1800):''}catch{return ''}}
const segment=['Todos inscritos','Prospecto','Novo cliente','Ativo','Recompra próxima','Em risco','Inativo','VIP','Uma compra','Histórico insuficiente']
const types=['header','heading','text','image','button','product','divider','spacer','coupon','columns']
function cleanBlock(b:any){return {id:txt(b.id,80),type:types.includes(b.type)?b.type:'text',text:txt(b.text,5000),title:txt(b.title,250),image:link(b.image),url:link(b.url),alt:txt(b.alt,250),price:txt(b.price,60),sku:txt(b.sku,180),secondTitle:txt(b.secondTitle,250),secondText:txt(b.secondText,5000),bg:color(b.bg,'#ffffff'),fg:color(b.fg,'#382b33'),align:['left','center','right'].includes(b.align)?b.align:'center',padding:Math.max(0,Math.min(60,Number(b.padding)||0))}}
function clean(w:any){return {campaigns:(Array.isArray(w?.campaigns)?w.campaigns:[]).slice(0,100).map((c:any)=>({id:txt(c.id,80),title:txt(c.title,200),subject:txt(c.subject,180),preheader:txt(c.preheader,240),date:date(c.date),segment:segment.includes(c.segment)?c.segment:'Todos inscritos',status:['Rascunho','Em revisão','Aprovado'].includes(c.status)?c.status:'Rascunho',background:color(c.background,'#f5eef1'),accent:color(c.accent,'#805365'),blocks:(Array.isArray(c.blocks)?c.blocks:[]).slice(0,60).map(cleanBlock)})).filter((c:any)=>c.id&&c.title)}}
function dbHeaders(x:any={}){const h=new Headers({apikey:SERVICE||'',...x});if(SERVICE&&!SERVICE.startsWith('sb_secret_'))h.set('Authorization','Bearer '+SERVICE);return h}
async function brevo(path:string){const k=Deno.env.get('BREVO_API_KEY')?.trim();if(!k)throw Error('brevo_nao_configurado');const r=await fetch('https://api.brevo.com/v3/'+path,{headers:{'api-key':k,accept:'application/json'},signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error('brevo_http_'+r.status);return await r.json()}
const number=(v:any)=>v==null?null:Number.isFinite(Number(v))?Number(v):null
async function catalog(){
const client_id=Deno.env.get('SHOPIFY_CLIENT_ID')?.trim(),client_secret=Deno.env.get('SHOPIFY_CLIENT_SECRET')?.trim();if(!client_id||!client_secret)throw Error('shopify_credenciais')
const r=await fetch('https://'+SHOP+'/admin/oauth/access_token',{method:'POST',redirect:'error',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id,client_secret,grant_type:'client_credentials'}),signal:AbortSignal.timeout(12000)})
const t=await r.json().catch(()=>null);if(!r.ok||!t?.access_token)throw Error('shopify_autenticacao')
let after=null;const products=[]
for(let i=0;i<10;i++){const res=await fetch('https://'+SHOP+'/admin/api/2026-10/graphql.json',{method:'POST',headers:{'Content-Type':'application/json','X-Shopify-Access-Token':t.access_token},body:JSON.stringify({query:'query Catalog($after:String){products(first:100,after:$after,query:"status:active"){pageInfo{hasNextPage endCursor} nodes{id title status onlineStoreUrl featuredMedia{preview{image{url}}} priceRangeV2{minVariantPrice{amount currencyCode} maxVariantPrice{amount currencyCode}}}}}',variables:{after}}),signal:AbortSignal.timeout(12000)});const j=await res.json().catch(()=>null),page=j?.data?.products;if(!res.ok||j?.errors?.length||!Array.isArray(page?.nodes))throw Error('shopify_catalogo_permissoes');for(const x of page.nodes){if(x.status==='ACTIVE'&&link(x.onlineStoreUrl))products.push({id:x.id,title:x.title,url:link(x.onlineStoreUrl),image:link(x.featuredMedia?.preview?.image?.url),min:x.priceRangeV2?.minVariantPrice?.amount,max:x.priceRangeV2?.maxVariantPrice?.amount,currency:x.priceRangeV2?.minVariantPrice?.currencyCode})}if(!page.pageInfo.hasNextPage)return {products,complete:true};after=page.pageInfo.endCursor;if(!after)throw Error('shopify_paginacao')}return {products,complete:false}}
Deno.serve(async req=>{
const o=req.headers.get('origin')||'',h=new Headers({'Cache-Control':'private, no-store','Vary':'Origin','Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info'});if(o&&allow(o))h.set('Access-Control-Allow-Origin',o)
const reply=(x:any,s=200)=>Response.json(x,{status:s,headers:h})
if(o&&!allow(o))return reply({error:'Origem não autorizada'},403)
if(req.method==='OPTIONS')return new Response(null,{status:204,headers:h})
if(!['GET','POST'].includes(req.method))return reply({error:'Método não permitido'},405)
try{
const a=req.headers.get('authorization')||'';if(!a.startsWith('Bearer '))return reply({error:'Sessão necessária'},401)
const ar=await fetch(BASE+'/auth/v1/user',{headers:{apikey:PUB||'',Authorization:a},signal:AbortSignal.timeout(8000)});if(!ar.ok)return reply({error:'Sessão inválida'},401)
const user=await ar.json();if(!user.id||user.app_metadata?.skin_report_account_id!==ACCOUNT)return reply({error:'Acesso não autorizado'},403)
if(!SERVICE)return reply({error:'Serviço indisponível'},503)
const action=new URL(req.url).searchParams.get('action')||'workspace'
if(req.method==='POST'){
if(action!=='workspace')return reply({error:'Envios e outras operações estão desativados'},405)
const raw=await req.text();if(raw.length>1500000)return reply({error:'Limite excedido'},413)
const workspace=clean(JSON.parse(raw));const r=await fetch(BASE+'/rest/v1/skin_email_studio?on_conflict=account_id',{method:'POST',headers:dbHeaders({'Content-Type':'application/json',Prefer:'resolution=merge-duplicates,return=minimal'}),body:JSON.stringify({account_id:ACCOUNT,workspace,updated_at:new Date().toISOString(),updated_by:user.id}),signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('salvar_studio');return reply({workspace})}
if(action==='workspace'){const r=await fetch(BASE+'/rest/v1/skin_email_studio?account_id=eq.'+ACCOUNT+'&select=workspace,updated_at',{headers:dbHeaders(),signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('ler_studio');const rows=await r.json();return reply({workspace:clean(rows[0]?.workspace||{}),sendingEnabled:false,brevoConfigured:!!Deno.env.get('BREVO_API_KEY')?.trim(),unlayerProjectId: /^\d+$/.test(Deno.env.get('UNLAYER_PROJECT_ID')||'')?Deno.env.get('UNLAYER_PROJECT_ID'):null})}
if(action==='catalog')return reply(await catalog())
if(action==='reports'){
if(!Deno.env.get('BREVO_API_KEY')?.trim())return reply({connected:false,campaigns:[],sendingEnabled:false})
const [s,ds]=await Promise.all([brevo('senders'),brevo('senders/domains')]);const campaigns=[]
let complete=false
for(let offset=0;offset<500;offset+=50){const b=await brevo('emailCampaigns?statistics=globalStats&limit=50&offset='+offset+'&sort=desc&status=sent');const rows=b.campaigns||[];for(const c of rows){const g=c.statistics?.globalStats;campaigns.push({id:c.id,name:c.name,subject:c.subject,sentDate:c.sentDate,stats:g?{sent:number(g.sent),delivered:number(g.delivered),opens:number(g.uniqueViews),clickers:number(g.clickers),uniqueClicks:number(g.uniqueClicks),hardBounces:number(g.hardBounces),softBounces:number(g.softBounces),complaints:number(g.complaints),unsubscriptions:number(g.unsubscriptions)}:null})}if(rows.length<50){complete=true;break}}
return reply({connected:true,complete,sendingEnabled:false,senders:(s.senders||[]).map((x:any)=>({id:x.id,name:x.name,email:x.email,active:x.active===true})),domains:(ds.domains||[]).map((d:any)=>({name:d.domainName||d.name,authenticated:d.authenticated===true})),campaigns,asOf:new Date().toISOString()})}
return reply({error:'Operação inválida'},400)
}catch(e){const m=e instanceof Error?e.message:'';return reply({error:/^(brevo_|shopify_|salvar_studio|ler_studio)/.test(m)?m:'Falha no Email Studio. Tente novamente.'},503)}
})