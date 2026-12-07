import test from 'node:test'
import assert from 'node:assert/strict'
import {PassThrough,Readable,Writable} from 'node:stream'
import {createScreenshotStore,s3FromEnv} from './api/screenshot-store.js'

function fakeGridfs(){
 const files=new Map()
 return {files,
  openUploadStreamWithId(id){const parts=[];return new Writable({write(c,e,done){parts.push(c);done()},final(done){files.set(String(id),Buffer.concat(parts));done()}})},
  openDownloadStream(id){const out=new PassThrough(),data=files.get(String(id));setImmediate(()=>{if(!data)return out.destroy(Error('missing'));out.emit('file',{});out.end(data)});return out}}
}
const fakeS3=(broken=false)=>{const objects=new Map();return {objects,
 async put(id,b){if(broken)throw Error('down');objects.set(id,b)},
 async get(id){if(broken)throw Error('down');return objects.has(id)?Readable.from([objects.get(id)]):null}}}
function response(){
 const parts=[],res=new Writable({write(c,e,done){parts.push(c);done()}})
 res.headers={};res.code=200;res.set=(k,v)=>{res.headers[k]=v}
 res.status=(c)=>{res.code=c;return res};res.json=(v)=>{res.body=v;res.end()}
 res.done=new Promise((ok)=>res.on('finish',()=>ok(Buffer.concat(parts))))
 return res
}
const png=Buffer.from('picture')
async function fetchBack(store,id){const res=response();await store.send(id,res);return {data:await res.done,res}}

test('without S3, screenshots stay in MongoDB',async()=>{
 assert.equal(await s3FromEnv({}),null)
 const gridfs=fakeGridfs(),store=createScreenshotStore(null,null,{gridfs}),id=await store.save(png)
 assert.deepEqual(gridfs.files.get(id),png)
 assert.deepEqual((await fetchBack(store,id)).data,png)
})
test('with S3, new screenshots go to S3 only',async()=>{
 const gridfs=fakeGridfs(),s3=fakeS3(),store=createScreenshotStore(null,s3,{gridfs}),id=await store.save(png)
 assert.equal(gridfs.files.size,0)
 const got=await fetchBack(store,id)
 assert.deepEqual(got.data,png);assert.equal(got.res.headers['Content-Type'],'image/png')
})
test('screenshots not yet moved still load',async()=>{
 const gridfs=fakeGridfs(),id=await createScreenshotStore(null,null,{gridfs}).save(png)
 assert.deepEqual((await fetchBack(createScreenshotStore(null,fakeS3(),{gridfs}),id)).data,png)
})
test('an S3 outage neither loses an upload nor reports a screenshot as missing',async(t)=>{
 t.mock.method(console,'error',()=>{})
 const gridfs=fakeGridfs(),store=createScreenshotStore(null,fakeS3(true),{gridfs}),id=await store.save(png)
 assert.deepEqual((await fetchBack(store,id)).data,png)
 assert.equal((await fetchBack(store,'0123456789abcdef01234567')).res.code,502)
})
