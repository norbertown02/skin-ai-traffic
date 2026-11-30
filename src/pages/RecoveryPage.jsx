import React,{useState,useEffect} from 'react'
const money=n=>Number(n||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})
const localDay=(offset=0)=>new Date(Date.now()+offset*86400000-3*3600000).toISOString().slice(0,10)
const initial='Olá, {nome}! 💖 Aqui é da Skin Beauty. Seus produtos ainda estão no carrinho. Podemos ajudar a finalizar sua compra?\n\n{link}\n\nSe preferir não receber lembretes, é só nos avisar.'
const statuses={SUBSCRIBED:'Autorizado',NEVER_SUBSCRIBED:'Nunca inscrito',UNSUBSCRIBED:'Descadastrado',UNKNOWN:'Não informado',PENDING:'Pendente'}
export default function RecoveryPage({session}){
 const [since,setSince]=useState(localDay(-14)),[until,setUntil]=useState(localDay())
 const [rows,setRows]=useState([]),[loaded,setLoaded]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[stamp,setStamp]=useState('')
 const [filter,setFilter]=useState('eligible'),[selected,setSelected]=useState([]),[message,setMessage]=useState(initial),[review,setReview]=useState(false),[done,setDone]=useState([])
 useEffect(()=>{setRows([]);setSelected([]);setLoaded(false);setReview(false)},[since,until])
 async function load(){
  setBusy(true);setError('');setReview(false);setLoaded(false);setRows([]);setSelected([])
  try{
   const base=import.meta.env.VITE_SUPABASE_URL,key=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
   if(!base||!key||!session?.access_token)throw Error('Conexão ou sessão indisponível')
   const url=new URL(base+'/functions/v1/checkout-recovery-preview')
   url.search=new URLSearchParams({since,until}).toString()
   const response=await fetch(url,{headers:{apikey:key,Authorization:'Bearer '+session.access_token},cache:'no-store'})
   const result=await response.json()
   if(!response.ok)throw Error(result.error||'Falha ao consultar a Shopify')
   setRows(result.rows);setStamp(result.asOf);setLoaded(true)
  }catch(e){setError(e.message)}finally{setBusy(false)}
 }
 const eligible=rows.filter(r=>r.eligible)
 const visible=rows.filter(r=>filter==='all'||(filter==='eligible'?r.eligible:r.phone))
 const chosen=eligible.filter(r=>selected.includes(r.id))
 const makeMessage=r=>message.replaceAll('{nome}',r.name.split(' ')[0]).replaceAll('{link}',r.url)
 const hasLink=message.includes('{link}')
 const sum=list=>list.filter(r=>r.currency==='BRL').reduce((s,r)=>s+r.amount,0)
 const panel={background:'var(--surface,#fff)',border:'1px solid rgba(125,100,120,.22)',borderRadius:16,padding:20,marginBottom:16}
 const btn={padding:'9px 13px',borderRadius:8,cursor:'pointer'}
 return <section style={{maxWidth:1280,margin:'0 auto'}}>
  <header style={{marginBottom:20}}><small>COMERCIAL · SHOPIFY</small><h1>Recuperação de vendas</h1><p>Checkouts reais, consentimento e links individuais. Prévia: disparos automáticos desativados.</p></header>
  <div style={panel}><h2>Selecionar período</h2><div style={{display:'flex',gap:12,flexWrap:'wrap',alignItems:'end'}}><label>De <input disabled={busy} type="date" value={since} onChange={e=>setSince(e.target.value)}/></label><label>Até <input disabled={busy} type="date" value={until} max={localDay()} onChange={e=>setUntil(e.target.value)}/></label><button className="btn primary" disabled={busy||!since||!until||since>until} onClick={load}>{busy?'Consultando…':'Consultar Shopify'}</button></div>{error&&<p role="alert" style={{color:'#b42318'}}>{error}</p>}{stamp&&loaded&&<small>Atualizado em {new Date(stamp).toLocaleString('pt-BR')}</small>}</div>
  {loaded&&<>
  <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(145px,1fr))',gap:12}}>{[['Abandonados',rows.length],['Com telefone',rows.filter(r=>r.phone).length],['Elegíveis',eligible.length],['Valor elegível',money(sum(eligible))]].map(([label,value])=><div key={label} style={panel}><small>{label}</small><h2>{value}</h2></div>)}</div>
  <div style={panel}><h2>Destinatários</h2><p>Somente telefones com autorização explícita podem ser selecionados. O valor é potencial, não venda realizada.</p><div style={{display:'flex',gap:10,flexWrap:'wrap'}}><select value={filter} onChange={e=>setFilter(e.target.value)}><option value="eligible">Elegíveis</option><option value="phone">Com telefone</option><option value="all">Todos</option></select><button style={btn} onClick={()=>{setSelected(eligible.map(r=>r.id));setReview(false)}}>Selecionar elegíveis</button><button style={btn} onClick={()=>{setSelected([]);setReview(false)}}>Limpar seleção</button></div><div style={{overflowX:'auto'}}><table style={{width:'100%',textAlign:'left',marginTop:14}}><thead><tr><th></th><th>Cliente</th><th>Data</th><th>Telefone</th><th>Consentimento</th><th>Valor</th></tr></thead><tbody>{visible.map(r=><tr key={r.id}><td><input type="checkbox" aria-label={'Selecionar '+r.name} disabled={!r.eligible} checked={selected.includes(r.id)} onChange={e=>{setSelected(a=>e.target.checked?[...a,r.id]:a.filter(x=>x!==r.id));setReview(false)}}/></td><td>{r.name}<br/><small>{r.checkout}</small></td><td>{new Date(r.createdAt).toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo'})}</td><td>{r.phone||'—'}</td><td>{statuses[r.consent]||r.consent}{!r.eligible&&r.consent==='SUBSCRIBED'?' · link indisponível':''}</td><td>{r.currency==='BRL'?money(r.amount):r.amount+' '+r.currency}</td></tr>)}</tbody></table>{!visible.length&&<p>Nenhum checkout neste filtro.</p>}</div></div>
  <div style={panel}><h2>Preparar campanha</h2><p>Personalize a mensagem. Use {'{nome}'} e {'{link}'} para preencher automaticamente. Só anuncie urgência se a oferta realmente terminar.</p><textarea rows={7} style={{width:'100%',resize:'vertical',boxSizing:'border-box'}} value={message} onChange={e=>{setMessage(e.target.value);setReview(false)}}/><p>{chosen.length} selecionados · {money(sum(chosen))}</p>{!hasLink&&<p role="alert">Inclua {'{link}'} na mensagem.</p>}<button className="btn primary" disabled={!chosen.length||!hasLink||!message.trim()} onClick={()=>setReview(true)}>Revisar campanha</button>
  {review&&<div style={{marginTop:18}}><h3>Revisão manual</h3><p>Confirme se o checkout ainda está aberto antes de enviar. Nenhuma mensagem é disparada pelo sistema. Recarregue a consulta se necessário.</p>{chosen.map(r=><div key={r.id} style={{borderTop:'1px solid #ddd',padding:'14px 0'}}><strong>{r.name}</strong><p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{makeMessage(r)}</p><a target="_blank" rel="noopener noreferrer" href={'https://wa.me/'+r.phone+'?text='+encodeURIComponent(makeMessage(r))}>Abrir WhatsApp com mensagem</a><label style={{marginLeft:14}}><input type="checkbox" checked={done.includes(r.id)} onChange={e=>setDone(a=>e.target.checked?[...a,r.id]:a.filter(x=>x!==r.id))}/> Contato realizado (somente nesta sessão)</label></div>)}</div>}</div>
  </>}
  <div style={panel}><h2>Automação oficial Meta</h2><p>Desativada. Para habilitar: validar o acesso ao número oficial, modelo de marketing aprovado, consentimento atualizado e proteção contra duplicidade com automações da Shopify.</p><p>Próxima etapa: fila de envio, registros de entrega, cancelamento após compra e acompanhamento das conversões.</p></div>
 </section>
}
