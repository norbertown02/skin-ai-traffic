import test from 'node:test'
import assert from 'node:assert/strict'
import {formats,references,briefPrompt,formatEvidence} from '../src/lib/creativeStudio.mjs'
test('export formats',()=>assert.deepEqual(formats['4:5'],[1080,1350]))
test('only eligible historical static references',()=>{const a=[{id:'v',video_id:'1',image_url:'x',metrics:{spend:50,purchases:20}},{id:'a',image_url:'x',metrics:{spend:10,purchases:2}},{id:'b',thumbnail_url:'x',metrics:{spend:100,purchases:3}},{id:'c',image_url:'x',metrics:{spend:0}}];assert.deepEqual(references(a).map(x=>x.id),['b','a'])})
test('prompt requests no fabricated packaging or text',()=>assert.match(briefPrompt('produto','topo',''),/Não gere embalagens/))
test('evidence distinguishes attributed purchases',()=>assert.match(formatEvidence({id:'a',metrics:{purchases:3}}),/compras atribuídas/))
