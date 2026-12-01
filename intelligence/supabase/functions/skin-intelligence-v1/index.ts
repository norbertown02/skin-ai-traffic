const ACCOUNT='2985215308420830', SHOP='9a70ec-cf.myshopify.com'
const BASE=Deno.env.get('SUPABASE_URL')!
const env=(name:string)=>{try{return JSON.parse(Deno.env.get(name)||'{}').default}catch{return null}}
const PUB=env('SUPABASE_PUBLISHABLE_KEYS')||Deno.env.get('SUPABASE_ANON_KEY')
const SERVICE=env('SUPABASE_SECRET_KEYS')||Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
const allowed=(o:string)=>/^https:\/\/skin-beauty-intelligence(?:-[a-z0-9]+-nutrialle-s-projects|-nutrialle-s-projects)?\.vercel\.app$/.test(o)
const day=(s:string)=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s
const number=(x:unknown)=>Number.isFinite(Number(x))?Number(x):0
const metrics=['spend','impressions','link_clicks','landing_page_views','add_to_cart','checkouts','purchases','revenue','video_plays','video_25','video_50','video_75','video_95','video_100']
function aggregate(rows:any[],key:(r:any)=>string){const map=new Map<string,any>();for(const row of rows){const k=key(row);const a=map.get(k)||{key:k,...Object.fromEntries(metrics.map(m=>[m,0]))};for(const m of metrics)a[m]+=number(row[m]);map.set(k,a)}return [...map.values()]}
function groupOrders(rows:any[],key:(r:any)=>string){const map=new Map<string,any>();for(const row of rows){const k=key(row);const a=map.get(k)||{key:k,orders:0,revenue:0};a.orders++;a.revenue+=number(row.total_amount);map.set(k,a)}return [...map.values()].sort((a,b)=>b.revenue-a.revenue)}
async function read(table:string,params:Record<string,string>,max=40000){const out:any[]=[];for(let offset=0;offset<max;offset+=1000){const u=new URL(BASE+'/rest/v1/'+table);for(const [k,v] of Object.entries(params))u.searchParams.append(k,v);const h=new Headers({apikey:SERVICE||'','Range-Unit':'items',Range:offset+'-'+(offset+999)});if(SERVICE&&!SERVICE.startsWith('sb_secret_'))h.set('Authorization','Bearer '+SERVICE);const r=await fetch(u,{headers:h,signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('Falha de leitura: '+table+' ('+r.status+')');const page=await r.json();if(!Array.isArray(page))throw Error('Resposta inválida: '+table);out.push(...page);if(page.length<1000)return out}throw Error('Volume superior ao limite de consulta: '+table)}
const fields='date,ad_id,'+metrics.join(',')
function cleanPlan(p:any){if(!p||typeof p!=='object'||Array.isArray(p))throw Error('Planejamento inválido');const text=(s:any,n=200)=>String(s??'').slice(0,n);const positive=(x:any)=>Math.min(100000000,Math.max(0,number(x)));const tasks=(Array.isArray(p.tasks)?p.tasks:[]).slice(0,250).map((t:any)=>({id:text(t.id,80),title:text(t.title),kind:text(t.kind,40),status:['Planejado','Em andamento','Concluído'].includes(t.status)?t.status:'Planejado',deadline:day(t.deadline)?t.deadline:'',notes:text(t.notes,1500)}));const costs=(Array.isArray(p.costs)?p.costs:[]).slice(0,250).map((c:any)=>({sku:text(c.sku,80),product:text(c.product),price:positive(c.price),cost:positive(c.cost),packaging:positive(c.packaging),freight:positive(c.freight),tax:Math.min(100,positive(c.tax)),fees:Math.min(100,positive(c.fees)),refund:Math.min(100,positive(c.refund))}));return {tasks,costs,goals:{revenue:positive(p.goals?.revenue),orders:positive(p.goals?.orders),budget:positive(p.goals?.budget)}}}

async function shopFunnel(start:string,end:string,prevStart:string,prevEnd:string){
 const client_id=Deno.env.get('SHOPIFY_CLIENT_ID')?.trim(),client_secret=Deno.env.get('SHOPIFY_CLIENT_SECRET')?.trim()
 if(!client_id||!client_secret)throw Error('shopify_credenciais')
 const r=await fetch('https://'+SHOP+'/admin/oauth/access_token',{method:'POST',redirect:'error',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id,client_secret,grant_type:'client_credentials'}),signal:AbortSignal.timeout(12000)})
 const t=await r.json().catch(()=>null);if(!r.ok||!t?.access_token)throw Error('shopify_autenticacao')
 const cols=['sessions','sessions_with_cart_additions','sessions_that_reached_checkout','sessions_that_completed_checkout']
 async function query(a:string,b:string,group=''){
 const sql='FROM sessions SHOW '+cols.join(', ')+(group?' GROUP BY '+group:'')+' SINCE '+a+' UNTIL '+b+(group?' ORDER BY sessions DESC LIMIT 20':'')
 const res=await fetch('https://'+SHOP+'/admin/api/2026-10/graphql.json',{method:'POST',headers:{'Content-Type':'application/json','X-Shopify-Access-Token':t.access_token},body:JSON.stringify({query:'query Analytics($q:String!){shopifyqlQuery(query:$q){parseErrors tableData{rows}}}',variables:{q:sql}}),signal:AbortSignal.timeout(20000)})
 const j=await res.json().catch(()=>null),q=j?.data?.shopifyqlQuery
 if(!res.ok||j?.errors?.length)throw Error('shopify_analytics_permissoes')
 if(q?.parseErrors?.length||!Array.isArray(q?.tableData?.rows))throw Error('shopify_analytics_consulta')
 return q.tableData.rows.map((row:any)=>({key:group?String(row[group]||'Sem classificação'):'total',...Object.fromEntries(cols.map(k=>[k,row[k]!=null&&Number.isFinite(Number(row[k]))?Number(row[k]):null]))}))
 }
 const [now,prev,devices,sources]=await Promise.allSettled([query(start,end),query(prevStart,prevEnd),query(start,end,'session_device_type'),query(start,end,'referrer_source')])
 if(now.status!=='fulfilled')throw now.reason
 return {current:now.value[0]||null,previous:prev.status==='fulfilled'?prev.value[0]||null:null,devices:devices.status==='fulfilled'?devices.value:null,sources:sources.status==='fulfilled'?sources.value:null,period:{start,end,prevStart,prevEnd},asOf:new Date().toISOString()}
}

Deno.serve(async req=>{
 const origin=req.headers.get('origin')||''
 const headers=new Headers({'Cache-Control':'private, no-store','Vary':'Origin','Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info'})
 if(origin&&allowed(origin))headers.set('Access-Control-Allow-Origin',origin)
 const reply=(x:unknown,status=200)=>Response.json(x,{status,headers})
 if(origin&&!allowed(origin))return reply({error:'Origem não autorizada'},403)
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers})
 if(!['GET','POST'].includes(req.method))return reply({error:'Método inválido'},405)
 try{
 const authorization=req.headers.get('authorization')||''
 if(!authorization.startsWith('Bearer '))return reply({error:'Sessão necessária'},401)
 const auth=await fetch(BASE+'/auth/v1/user',{headers:{apikey:PUB||'',Authorization:authorization},signal:AbortSignal.timeout(8000)})
 if(!auth.ok)return reply({error:'Sessão expirada'},401)
 const user=await auth.json()
 if(!user.id||user.app_metadata?.skin_report_account_id!==ACCOUNT)return reply({error:'Usuário sem autorização Skin Beauty'},403)
 if(!SERVICE)return reply({error:'Serviço indisponível'},503)
 const q=new URL(req.url).searchParams, action=q.get('action')||'report'
 if(req.method==='POST'){
 if(action!=='workspace')return reply({error:'Operação inválida'},400)
 const raw=await req.text();if(raw.length>300000)return reply({error:'Limite excedido'},413)
 const plan=cleanPlan(JSON.parse(raw));const h=new Headers({apikey:SERVICE,'Content-Type':'application/json',Prefer:'resolution=merge-duplicates,return=minimal'});if(!SERVICE.startsWith('sb_secret_'))h.set('Authorization','Bearer '+SERVICE)
 const r=await fetch(BASE+'/rest/v1/skin_intelligence_workspace?on_conflict=account_id',{method:'POST',headers:h,body:JSON.stringify({account_id:ACCOUNT,plan,updated_by:user.id,updated_at:new Date().toISOString()}),signal:AbortSignal.timeout(10000)})
 if(!r.ok)throw Error('Não foi possível salvar o planejamento')
 return reply({plan})
 }
 const start=q.get('since')||'',end=q.get('until')||''
 if(action==='workspace'){const rows=await read('skin_intelligence_workspace',{account_id:'eq.'+ACCOUNT,select:'plan,updated_at'});return reply({plan:cleanPlan(rows[0]?.plan||{}),updatedAt:rows[0]?.updated_at||null})}
 if(!day(start)||!day(end)||start>end||Date.parse(end)-Date.parse(start)>365*86400000)return reply({error:'Selecione um intervalo válido de até 366 dias'},400)
 if(action==='recovery'){
 const query=new URLSearchParams({since:start,until:end})
 const r=await fetch(BASE+'/functions/v1/checkout-recovery-preview?'+query,{headers:{apikey:PUB||'',Authorization:authorization},signal:AbortSignal.timeout(50000)})
 return reply(await r.json(),r.status)
 }
 if(!['report','shopify-funnel'].includes(action))return reply({error:'Operação inválida'},400)
 const span=Math.round((Date.parse(end)-Date.parse(start))/86400000)+1
 const prevStart=new Date(Date.parse(start)-span*86400000).toISOString().slice(0,10),prevEnd=new Date(Date.parse(start)-86400000).toISOString().slice(0,10)
 if(action==='shopify-funnel'){try{return reply(await shopFunnel(start,end,prevStart,prevEnd))}catch(e){return reply({error:e instanceof Error?e.message:'shopify_analytics_indisponivel'},503)}}
 const range=(a:string,b:string)=>'(date.gte.'+a+',date.lte.'+b+')'
 const account={account_id:'eq.'+ACCOUNT}
 const from=new Date(prevStart+'T00:00:00-03:00').toISOString(),to=new Date(Date.parse(end+'T00:00:00-03:00')+86400000).toISOString()
 const [daily,ads,campaigns,sets,creatives,orders,items,monthly,sync,planRows]=await Promise.all([
 read('ad_metrics_daily',{...account,select:fields,and:range(prevStart,end),order:'date.asc,ad_id.asc'}),
 read('ads',{...account,select:'id,campaign_id,ad_set_id,creative_id,name,effective_status',order:'id.asc'}),
 read('campaigns',{...account,select:'id,name,objective,effective_status',order:'id.asc'}),
 read('ad_sets',{...account,select:'id,campaign_id,name,effective_status,optimization_goal,audience_type',order:'id.asc'}),
 read('creatives',{...account,select:'id,name,headline,primary_text,thumbnail_url,image_url,video_id',order:'id.asc'}),
 read('shopify_orders',{shop_domain:'eq.'+SHOP,select:'id,processed_at,currency,total_amount,cancelled_at,customer_order_index,financial_status,source_name,utm_campaign,utm_source,utm_medium,attribution_ready,line_items_complete',and:'(processed_at.gte.'+from+',processed_at.lt.'+to+')',order:'processed_at.asc,id.asc'}),
 read('shopify_order_items',{shop_domain:'eq.'+SHOP,select:'order_id,sku,title,quantity,current_quantity,total_amount',order:'order_id.asc,id.asc'}),
 read('shopify_metrics_monthly',{shop_domain:'eq.'+SHOP,select:'month_start,through_date,total_sales,orders,sessions,sessions_with_cart,sessions_reached_checkout,sessions_converted,synced_at',order:'month_start.asc'}),
 read('shopify_sync_config',{shop_domain:'eq.'+SHOP,select:'enabled,last_success_at,last_error_code'}),
 read('skin_intelligence_workspace',{account_id:'eq.'+ACCOUNT,select:'plan'})
 ])
 const [delivery,audience]=await Promise.all([
 read('ad_delivery_metrics_daily',{...account,select:'date,ad_id,publisher_platform,platform_position,spend,impressions,link_clicks,purchases,revenue',and:range(start,end),order:'date.asc,ad_id.asc,publisher_platform.asc,platform_position.asc'}),
 read('ad_audience_metrics_daily',{...account,select:'date,ad_id,breakdown,age,gender,region,spend,impressions,link_clicks,purchases,revenue',and:range(start,end),order:'date.asc,ad_id.asc,breakdown.asc,age.asc,gender.asc,region.asc'})
 ])
 const adMap=new Map(ads.map(a=>[a.id,a])), cMap=new Map(campaigns.map(a=>[a.id,a])), sMap=new Map(sets.map(a=>[a.id,a])), crMap=new Map(creatives.map(a=>[a.id,a]))
 const current=daily.filter(r=>r.date>=start),previous=daily.filter(r=>r.date<start)
 const rows=orders.filter(o=>!o.cancelled_at&&o.currency==='BRL').map(o=>({...o,localDay:new Date(Date.parse(o.processed_at)-3*3600000).toISOString().slice(0,10)}))
 const curOrders=rows.filter(o=>o.localDay>=start),oldOrders=rows.filter(o=>o.localDay<start),ids=new Set(curOrders.map(o=>o.id))
 const totals=(arr:any[])=>({orders:arr.length,revenue:arr.reduce((s,o)=>s+number(o.total_amount),0),utm:arr.filter(o=>o.utm_campaign).length,new:arr.filter(o=>Number(o.customer_order_index)===1).length,returning:arr.filter(o=>Number(o.customer_order_index)>1).length})
 const products=new Map<string,any>()
 for(const i of items){if(!ids.has(i.order_id))continue;const k=i.sku||i.title||'Sem SKU';const a=products.get(k)||{key:k,name:i.title,quantity:0,revenue:0};a.quantity+=number(i.current_quantity??i.quantity);a.revenue+=number(i.total_amount);products.set(k,a)}
 const by=(type:string,map:Map<string,any>)=>aggregate(current,r=>String(adMap.get(r.ad_id)?.[type]||'Desconhecido')).map(r=>({...r,...(map.get(r.key)||{})})).sort((a,b)=>b.spend-a.spend)
 const groups=aggregate(audience,r=>[r.breakdown,r.age||'',r.gender||'',r.region||''].join(' · '))
 const trend=(m:any[],o:any[])=>{const mm=new Map(aggregate(m,r=>r.date).map(x=>[x.key,x])),oo=new Map(groupOrders(o,r=>r.localDay).map(x=>[x.key,x]));return [...new Set([...mm.keys(),...oo.keys()])].sort().map(k=>({key:k,...(mm.get(k)||{}),metaAvailable:mm.has(k),shopify:oo.get(k)?.revenue||0,shopifyOrders:oo.get(k)?.orders||0}))}
 const trends=trend(current,curOrders),previousDaily=trend(previous,oldOrders)
 const previousBy=(type:string)=>aggregate(previous,r=>String(type==='ad_id'?r.ad_id:adMap.get(r.ad_id)?.[type]||'Desconhecido'))
 const campaignDaily=aggregate(current,r=>r.date+'|'+(adMap.get(r.ad_id)?.campaign_id||'Desconhecido')).map(r=>({...r,date:r.key.split('|')[0],campaignId:r.key.split('|')[1]}))
 return reply({period:{start,end,prevStart,prevEnd},meta:aggregate(current,()=> 'total')[0]||null,previousMeta:aggregate(previous,()=> 'total')[0]||null,shopify:totals(curOrders),previousShopify:totals(oldOrders),daily:trends,previousDaily,campaignDaily,previousBreakdowns:{campaigns:previousBy('campaign_id'),sets:previousBy('ad_set_id'),ads:previousBy('ad_id')},campaigns:by('campaign_id',cMap),sets:by('ad_set_id',sMap),ads:aggregate(current,r=>r.ad_id).map(r=>({...r,...(adMap.get(r.key)||{})})).sort((a,b)=>b.spend-a.spend),creatives:by('creative_id',crMap),placements:aggregate(delivery,r=>r.publisher_platform+' · '+r.platform_position),audience:groups,products:[...products.values()].sort((a,b)=>b.revenue-a.revenue),origins:groupOrders(curOrders,o=>o.utm_campaign||'Sem UTM de campanha'),channels:groupOrders(curOrders,o=>o.utm_source||o.source_name||'Sem origem'),monthly,sync:sync[0]||null,metaLastDate:current.at(-1)?.date||null,workspace:cleanPlan(planRows[0]?.plan||{}),quality:{allOrders:orders.length,excludedOrders:orders.length-rows.length,completeItems:curOrders.filter(o=>o.line_items_complete).length}})
 }catch(e){return reply({error:e instanceof Error&&/^(Falha de leitura|Volume superior|Resposta inválida|Não foi possível salvar)/.test(e.message)?e.message:'Não foi possível concluir a consulta. Tente novamente.'},503)}
})
