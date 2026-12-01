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


const stageNames=['Topo','Meio','Fundo','Misto','Não classificado']
const norm=(s:any)=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
function audienceStage(name:any){const n=norm(name);if(/lookalike|semelhant|\blal\b/.test(n))return 'Topo';if(/comprador|clientes|purchase|compras|add.to.cart|add cart|checkout|carrinho|atc\b/.test(n))return 'Fundo';if(/remarketing|rematketing|rmkt|visitant|site|seguidor|engaj|video.?view|interag|engagement/.test(n))return 'Meio';return 'Não classificado'}
function classifySet(a:any){const t=a?.targeting;const names=(Array.isArray(t?.custom_audiences)?t.custom_audiences:[]).map((v:any)=>audienceStage(v.name));const unique=[...new Set(names)];if(unique.length>1)return 'Misto';if(unique.length===1)return unique[0];const label=norm(a?.name);if(/semelhant|lookalike|\blal\b|frio|aberto|interesse/.test(label))return 'Topo';if(!t)return 'Não classificado';if(/remarketing|rmkt|base/.test(label))return 'Não classificado';if(!names.length)return 'Topo';return 'Não classificado'}
const shift=(x:string,n:number)=>new Date(Date.parse(x)+86400000*n).toISOString().slice(0,10)
function reachBounds(rows:any[]){const values=rows.map(r=>r.reach==null?null:Number(r.reach));if(!values.length||values.some(v=>v===null||!Number.isFinite(v)))return null;return {lower:Math.max(0,...values as number[]),upper:values.reduce((a:number,v:any)=>a+v,0)}}
async function metaAudienceSizes(ids:string[]){const token=Deno.env.get('META_ACCESS_TOKEN')?.trim(),version=Deno.env.get('META_API_VERSION')?.trim(),acct=Deno.env.get('META_AD_ACCOUNT_ID')?.trim().replace(/^act_/,'');if(!token||!version||!/^v\d+\.\d+$/.test(version)||acct!==ACCOUNT)throw Error('Meta não configurada')
 const secret=Deno.env.get('META_APP_SECRET')?.trim();let proof='';if(secret){const enc=new TextEncoder(),key=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);proof=[...new Uint8Array(await crypto.subtle.sign('HMAC',key,enc.encode(token)))].map(v=>v.toString(16).padStart(2,'0')).join('')}
 const result:any[]=[];for(let i=0;i<ids.length;i+=15){const u=new URL('https://graph.facebook.com/'+version+'/');u.searchParams.set('ids',ids.slice(i,i+15).join(','));u.searchParams.set('fields','id,name,subtype,approximate_count_lower_bound,approximate_count_upper_bound');if(proof)u.searchParams.set('appsecret_proof',proof);const r=await fetch(u,{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(12000),redirect:'error'});const j=await r.json().catch(()=>null);if(!r.ok||j?.error||!j)throw Error('Meta não disponibilizou estimativas de público');for(const id of ids.slice(i,i+15)){const a=j[id];if(!a||a.error)continue;const lower=a.approximate_count_lower_bound,upper=a.approximate_count_upper_bound;result.push({id,name:a.name,subtype:a.subtype,lower:lower!=null&&Number(lower)>=0?Number(lower):null,upper:upper!=null&&Number(upper)>=0?Number(upper):null})}}
 return result
}
async function audienceFunnel(start:string,end:string){
 const account={account_id:'eq.'+ACCOUNT};const [sets,ads,daily]=await Promise.all([
 read('ad_sets',{...account,select:'id,name,audience_type,targeting,effective_status',order:'id.asc'}),
 read('ads',{...account,select:'id,ad_set_id',order:'id.asc'}),
 read('ad_metrics_daily',{...account,select:'date,ad_id,reach,'+metrics.join(','),and:'(date.gte.'+start+',date.lte.'+end+')',order:'date.asc,ad_id.asc'})
 ])
 const adSet=new Map(ads.map(a=>[a.id,a.ad_set_id])),classified=sets.map(a=>({id:a.id,name:a.name,status:a.effective_status,stage:classifySet(a),expanded:a.targeting?.targeting_automation?.advantage_audience===1,custom:(Array.isArray(a.targeting?.custom_audiences)?a.targeting.custom_audiences:[]).filter((x:any)=>/^\d+$/.test(x.id)).map((x:any)=>({id:x.id,name:x.name,stage:audienceStage(x.name)}))})),sm=new Map(classified.map(a=>[a.id,a]))
 const groups=stageNames.map(stage=>{const rows=daily.filter(r=>(sm.get(adSet.get(r.ad_id))?.stage||'Não classificado')===stage);return {stage,sets:classified.filter(a=>a.stage===stage).length,active:classified.filter(a=>a.stage===stage&&a.status==='ACTIVE').length,reach:reachBounds(rows),metrics:aggregate(rows,()=>stage)[0]||null}})
 const activeAudiences=new Map<string,any>();for(const a of classified.filter(a=>a.status==='ACTIVE'))for(const x of a.custom)activeAudiences.set(x.id,x)
 let sizes:any[]=[],sizeError=null;try{if(activeAudiences.size)sizes=await metaAudienceSizes([...activeAudiences.keys()])}catch(e){sizeError=e instanceof Error?e.message:'Estimativas indisponíveis'}
 const sizeMap=new Map(sizes.map(a=>[a.id,a]));return {period:{start,end},groups,sets:classified,audiences:[...activeAudiences.values()].map(a=>({...a,...(sizeMap.get(a.id)||{}),stage:a.stage})),sizeError,asOf:new Date().toISOString()}
}
async function creativeHealth(end:string,window:number){
 const today=new Date(Date.now()-3*3600000).toISOString().slice(0,10),last=end<today?end:shift(today,-1),start=shift(last,1-window),prevEnd=shift(start,-1),prevStart=shift(start,-window),account={account_id:'eq.'+ACCOUNT}
 const [daily,ads,creatives,sets,campaigns]=await Promise.all([
 read('ad_metrics_daily',{...account,select:fields+',reach',and:'(date.gte.'+prevStart+',date.lte.'+last+')',order:'date.asc,ad_id.asc'}),
 read('ads',{...account,select:'id,name,campaign_id,ad_set_id,creative_id,effective_status',order:'id.asc'}),
 read('creatives',{...account,select:'id,name,headline,primary_text,thumbnail_url,image_url,video_id',order:'id.asc'}),
 read('ad_sets',{...account,select:'id,name,optimization_goal,targeting',order:'id.asc'}),
 read('campaigns',{...account,select:'id,name,objective',order:'id.asc'})
 ])
 const adMap=new Map(ads.map(a=>[a.id,a])),crMap=new Map(creatives.map(a=>[a.id,a])),setMap=new Map(sets.map(a=>[a.id,a])),campaignMap=new Map(campaigns.map(a=>[a.id,a]))
 const ratio=(a:number,b:number)=>b>0?a/b:null
 const summarize=(rows:any[])=>{if(!rows.length)return null;const x=aggregate(rows,()=> 'total')[0];const reach=rows.every(r=>r.reach!=null)?rows.reduce((n,r)=>n+number(r.reach),0):0;return {...x,days:new Set(rows.map(r=>r.date)).size,ctr:ratio(x.link_clicks,x.impressions),cpc:ratio(x.spend,x.link_clicks),cpm:ratio(x.spend*1000,x.impressions),roas:ratio(x.revenue,x.spend),cpa:ratio(x.spend,x.purchases),dailyFrequency:ratio(x.impressions,reach),lpRate:ratio(x.landing_page_views,x.link_clicks),videoHold:ratio(x.video_25,x.video_plays)}}
 const by=new Map<string,any[]>();for(const r of daily){const a=by.get(r.ad_id)||[];a.push(r);by.set(r.ad_id,a)}
 const rows=[...by.entries()].map(([id,days])=>{const ad=adMap.get(id),creative=crMap.get(ad?.creative_id),set=setMap.get(ad?.ad_set_id),campaign=campaignMap.get(ad?.campaign_id),a=summarize(days.filter(r=>r.date>=start)),b=summarize(days.filter(r=>r.date<start));const change=(x:any,y:any)=>x!=null&&y>0?(x-y)/y:null;const delta={ctr:change(a?.ctr,b?.ctr),cpc:change(a?.cpc,b?.cpc),cpm:change(a?.cpm,b?.cpm),frequency:change(a?.dailyFrequency,b?.dailyFrequency),roas:change(a?.roas,b?.roas)};const adequate=!!(a&&b&&a.days>=3&&b.days>=3&&a.impressions>=1000&&b.impressions>=1000&&a.link_clicks>=20&&b.link_clicks>=20);let state='Dados insuficientes',reason='Exige 3 dias com registro, 1.000 impressões e 20 cliques em cada janela.';if(!a){state='Sem veiculação recente';reason='Não há registro recente.'}else if(adequate){if(delta.ctr!==null&&delta.ctr<=-.2&&delta.cpc!==null&&delta.cpc>=.2){state=delta.frequency!==null&&delta.frequency>=.15?'Possível fadiga':'Perda de eficiência';reason='CTR caiu pelo menos 20% e CPC subiu pelo menos 20%; '+(state==='Possível fadiga'?'frequência diária ponderada também aumentou.':'investigue CPM, público, oferta e criativo.')}else if(delta.ctr!==null&&delta.ctr>=.2){state='Melhora de CTR';reason='CTR cresceu pelo menos 20%; valide conversões e rentabilidade.'}else{state='Monitorar';reason='Sem sinais simultâneos suficientes para apontar fadiga.'}}
 return {id,name:ad?.name||id,status:ad?.effective_status,creativeId:ad?.creative_id,thumbnail:creative?.thumbnail_url||creative?.image_url||null,headline:creative?.headline||null,campaign:campaign?.name,set:set?.name,stage:classifySet(set),current:a,previous:b,delta,state,reason,adequate,series:days.map(r=>({date:r.date,ctr:ratio(r.link_clicks,r.impressions),cpc:ratio(r.spend,r.link_clicks),spend:number(r.spend),frequency:ratio(r.impressions,number(r.reach))}))}
 }).sort((a,b)=>(b.current?.spend||0)-(a.current?.spend||0))
 return {period:{start,end:last,prevStart,prevEnd},rows,thresholds:{days:3,impressions:1000,clicks:20,ctrDrop:.2,cpcIncrease:.2,frequencyIncrease:.15}}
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
 if(!['report','shopify-funnel','audience-funnel','creative-health'].includes(action))return reply({error:'Operação inválida'},400)
 const span=Math.round((Date.parse(end)-Date.parse(start))/86400000)+1
 const prevStart=new Date(Date.parse(start)-span*86400000).toISOString().slice(0,10),prevEnd=new Date(Date.parse(start)-86400000).toISOString().slice(0,10)
 if(action==='shopify-funnel'){try{return reply(await shopFunnel(start,end,prevStart,prevEnd))}catch(e){return reply({error:e instanceof Error?e.message:'shopify_analytics_indisponivel'},503)}}
 if(action==='audience-funnel')return reply(await audienceFunnel(start,end))
 if(action==='creative-health')return reply(await creativeHealth(end,q.get('window')==='14'?14:7))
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
