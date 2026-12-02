import React,{useEffect,useMemo,useRef,useState} from 'react'
import {PageHeader,Surface} from '../components/UI.jsx'
import {formats,concepts,references,briefPrompt,formatEvidence} from '../lib/creativeStudio.mjs'
import {creativeBackgroundRequest} from '../api.js'
import '../creative-studio.css'
const money=v=>Number(v||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})
const readFile=file=>new Promise((resolve,reject)=>{
 if(!file||!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>8*1024*1024){reject(new Error('Use PNG, JPEG ou WebP de até 8 MB.'));return}
 const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(new Error('Falha ao ler imagem'));r.readAsDataURL(file)
})
const loadImage=src=>new Promise((resolve,reject)=>{const i=new Image();i.onload=()=>resolve(i);i.onerror=reject;i.src=src})
function wrap(ctx,text,x,y,maxWidth,lineHeight,maxLines=3){
 let line='',lines=[];for(const word of String(text).split(/\s+/)){const candidate=line?line+' '+word:word;if(ctx.measureText(candidate).width>maxWidth&&line){lines.push(line);line=word}else line=candidate}
 if(line)lines.push(line);for(let i=0;i<Math.min(maxLines,lines.length);i++)ctx.fillText(lines[i],x,y+i*lineHeight,maxWidth);return Math.min(lines.length,maxLines)
}
function cover(ctx,img,w,h){const k=Math.max(w/img.width,h/img.height);ctx.drawImage(img,(w-img.width*k)/2,(h-img.height*k)/2,img.width*k,img.height*k)}
function contain(ctx,img,x,y,w,h){const k=Math.min(w/img.width,h/img.height);ctx.drawImage(img,x+(w-img.width*k)/2,y+(h-img.height*k)/2,img.width*k,img.height*k)}
export default function CreativeStudio({data,workspace,onWorkspaceAction}){
 const refs=useMemo(()=>references(data?.deep?.creative_profiles||[]),[data])
 const products=useMemo(()=>[...new Set([...(workspace?.productMix||[]).map(x=>x.product_name),...(workspace?.products||[]).map(x=>x.product_name)].filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR')),[workspace])
 const [product,setProduct]=useState(''),[stage,setStage]=useState('topo'),[concept,setConcept]=useState('produto'),[format,setFormat]=useState('4:5'),[ref,setRef]=useState(''),[direction,setDirection]=useState(''),[headline,setHeadline]=useState(''),[body,setBody]=useState(''),[cta,setCta]=useState('Conheça'),[photo,setPhoto]=useState(''),[logo,setLogo]=useState(''),[background,setBackground]=useState(''),[baseColor,setBaseColor]=useState('#eee8e4'),[ink,setInk]=useState('#272329'),[busy,setBusy]=useState(false),[saving,setSaving]=useState(false),[msg,setMsg]=useState(''),[ready,setReady]=useState(false),[confirm,setConfirm]=useState(false)
 const canvas=useRef(null),selected=refs.find(x=>String(x.id)===ref),prompt=briefPrompt(concept,stage,direction)
 const drafts=(workspace?.items||[]).filter(x=>x.entity_type==='static_creative')
 useEffect(()=>{let alive=true;setReady(false)
  async function draw(){const el=canvas.current;if(!el)return;const [w,h]=formats[format];const ctx=el.getContext('2d')
   const [bg,ph,lg]=await Promise.all([background,photo,logo].map(src=>src?loadImage(src):null))
   if(!alive)return;el.width=w;el.height=h;ctx.fillStyle=baseColor;ctx.fillRect(0,0,w,h);if(bg)cover(ctx,bg,w,h)
   ctx.fillStyle='rgba(255,255,255,.84)';ctx.fillRect(0,0,w,h*.26);ctx.fillRect(0,h*.79,w,h*.21)
   if(ph)contain(ctx,ph,w*.12,h*.28,w*.76,h*.49)
   ctx.fillStyle=ink;ctx.textAlign='center';ctx.textBaseline='middle'
   if(lg)contain(ctx,lg,w*.32,h*.022,w*.36,h*.055)
   ctx.font='bold 58px Arial';wrap(ctx,headline||'Título do criativo',w/2,h*.13,w*.86,62,2)
   ctx.font='32px Arial';wrap(ctx,body,w/2,h*.84,w*.84,36,2)
   ctx.font='bold 36px Arial';ctx.fillText(cta,w/2,h*.945,w*.8);setReady(true)
  }draw().catch(()=>{if(alive){setReady(false);setMsg('Não foi possível montar a prévia. Revise os arquivos.')}})
  return()=>{alive=false}
 },[format,photo,logo,background,headline,body,cta,baseColor,ink])
 async function upload(e,setter){setMsg('');try{const file=e.target.files?.[0];if(file)setter(await readFile(file))}catch(err){setMsg(err.message)}}
 async function generate(){if(busy||!confirm)return;setBusy(true);setMsg('');try{const result=await creativeBackgroundRequest({concept,stage,direction,format});setBackground('data:image/png;base64,'+result.image);setMsg('Fundo gerado. Confira a composição antes de exportar.')}catch(e){setMsg(e.message)}finally{setBusy(false);setConfirm(false)}}
 async function save(){if(!product.trim()||!headline.trim()){setMsg('Informe o produto e o título.');return}setSaving(true);setMsg('')
 try{await onWorkspaceAction('save_item',{item:{kind:'task',title:'Criativo estático · '+product.slice(0,140),entity_type:'static_creative',entity_id:ref,primary_metric:'CPA / ROAS',status:'planned',hypothesis:('Testar '+concept+' em '+stage+'; '+formatEvidence(selected)).slice(0,1400),notes:JSON.stringify({version:1,product:product.slice(0,180),stage,concept,format,headline,body,cta,direction,ref,period:data?.bootstrap?.main?.period||null}).slice(0,2900)}});setMsg('Briefing salvo. As imagens ficam nesta sessão; exporte o PNG.')}catch(e){setMsg(e.message)}finally{setSaving(false)}}
 function exportPng(){if(!photo||!headline.trim()||!ready)return;canvas.current.toBlob(blob=>{if(!blob)return;const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='skin-static-'+format.replace(':','x')+'.png';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)},'image/png')}
 return <div className="page pro-page static-studio"><PageHeader eyebrow="PRODUÇÃO CRIATIVA" title="Creative Studio" description="Crie peças estáticas orientadas por referências do Meta, com fotos reais e textos revisados. Nada é publicado automaticamente."/>
 <div className="static-summary"><div><small>Referências estáticas com entrega no período</small><strong>{refs.length}</strong></div><div><small>Produtos disponíveis na base comercial</small><strong>{products.length}</strong></div><div><small>Briefings registrados</small><strong>{drafts.length}</strong></div></div>
 <div className="static-layout"><Surface title="01 · Briefing" description="Selecione a estratégia e revise os dados antes de produzir.">
 <div className="static-fields"><label>Produto<input list="studio-products" value={product} maxLength={180} onChange={e=>setProduct(e.target.value)} placeholder="Selecionar ou informar produto"/><datalist id="studio-products">{products.map(p=><option key={p} value={p}/>)}</datalist></label>
 <label>Funil<select value={stage} onChange={e=>setStage(e.target.value)}><option value="topo">Topo · descoberta</option><option value="meio">Meio · consideração</option><option value="fundo">Fundo · conversão</option></select></label>
 <label>Conceito<select value={concept} onChange={e=>setConcept(e.target.value)}>{concepts.map(([k,l])=><option key={k} value={k}>{l}</option>)}</select></label>
 <label>Formato<select value={format} onChange={e=>setFormat(e.target.value)}>{Object.entries(formats).map(([k,[w,h]])=><option key={k} value={k}>{k} · {w} × {h}</option>)}</select></label>
 <label className="wide">Referência histórica (opcional)<select value={ref} onChange={e=>setRef(e.target.value)}><option value="">Sem referência</option>{refs.map(p=><option key={p.id} value={String(p.id)}>{String(p.name||p.id).slice(0,100)} · {Number(p.metrics?.purchases||0)} compras · {money(p.metrics?.spend)}</option>)}</select><small>{formatEvidence(selected)}</small></label>
 <label className="wide">Direção visual<textarea rows="3" maxLength={400} value={direction} onChange={e=>setDirection(e.target.value)} placeholder="Estética, iluminação, cenário, cores…"/></label>
 <label className="wide">Título (revisar antes de exportar)<input maxLength={70} value={headline} onChange={e=>setHeadline(e.target.value)}/></label>
 <label className="wide">Texto de apoio<input maxLength={100} value={body} onChange={e=>setBody(e.target.value)}/></label>
 <label>CTA<input maxLength={30} value={cta} onChange={e=>setCta(e.target.value)}/></label>
 <label>Cor do texto<input type="color" value={ink} onChange={e=>setInk(e.target.value)}/></label>
 <label>Foto real do produto (PNG preferencial)<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>upload(e,setPhoto)}/></label>
 <label>Logo real (opcional)<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>upload(e,setLogo)}/></label>
 <label>Fundo próprio (opcional)<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>upload(e,setBackground)}/></label>
 <label>Cor base<input type="color" value={baseColor} onChange={e=>setBaseColor(e.target.value)}/></label></div>
 <div className="static-ai"><strong>Fundo por IA</strong><p>Somente o cenário é gerado. A foto real e o texto são compostos localmente. O serviço requer habilitação no servidor.</p><details><summary>Ver prompt</summary><p>{prompt}</p></details><label><input type="checkbox" checked={confirm} onChange={e=>setConfirm(e.target.checked)}/> Autorizo esta geração, que pode consumir créditos.</label><button className="btn primary" disabled={busy||!confirm} onClick={generate}>{busy?'Gerando…':'Gerar fundo com IA'}</button></div>
 </Surface><Surface title="02 · Composição" description="Prévia real do arquivo a exportar."><div className="static-preview"><canvas ref={canvas} aria-label="Prévia do criativo"/></div>{!photo&&<p>Envie uma fotografia real do produto para liberar a exportação.</p>}<div className="static-buttons"><button className="btn primary" disabled={!photo||!headline.trim()||!ready||busy} onClick={exportPng}>Exportar PNG</button><button className="btn ghost" disabled={saving||!product.trim()||!headline.trim()} onClick={save}>{saving?'Salvando…':'Salvar briefing'}</button></div><p role="status">{msg}</p><small>Confira logo, ortografia, alegações, contraste e área segura do posicionamento. As imagens desta sessão não são armazenadas automaticamente.</small></Surface></div>
 <Surface title="03 · Biblioteca de briefings" description="Registros persistidos no espaço de trabalho; não representam peças publicadas.">{drafts.length?drafts.map(d=><article className="static-draft" key={d.id}><strong>{d.title}</strong><small>{d.hypothesis}</small><details><summary>Detalhes do briefing</summary><pre>{d.notes}</pre></details></article>):<p>Nenhum briefing registrado.</p>}</Surface></div>
}
