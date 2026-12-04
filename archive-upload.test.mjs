import test from 'node:test'
import assert from 'node:assert/strict'
import express from './api/node_modules/express/index.js'
import {requestJson,ARCHIVE_UPLOAD_LIMIT} from './api/request-json.js'
test('archive parser accepts larger exports, limits ordinary requests, and explains oversized archives',async()=>{
 const app=express();app.use(requestJson());app.post(['/api/archive','/api/articles'],(req,res)=>res.json({size:req.body.data.length}))
 const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve))
 try{
  const base=`http://127.0.0.1:${server.address().port}`
  const body=JSON.stringify({data:'x'.repeat(5*1024*1024+300000)})
  let res=await fetch(base+'/api/archive',{method:'POST',headers:{'Content-Type':'application/json'},body});assert.equal(res.status,200);assert.equal((await res.json()).size,5*1024*1024+300000)
  res=await fetch(base+'/api/articles',{method:'POST',headers:{'Content-Type':'application/json'},body});assert.equal(res.status,413);assert.match((await res.json()).error,/5 MiB/)
  res=await fetch(base+'/api/archive',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({data:'x'.repeat(ARCHIVE_UPLOAD_LIMIT)})});assert.equal(res.status,413);assert.match((await res.json()).error,/12 MiB/)
 }finally{await new Promise(resolve=>server.close(resolve))}
})
