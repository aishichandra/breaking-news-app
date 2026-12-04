import test from 'node:test'
import assert from 'node:assert/strict'
import {ObjectId} from './api/node_modules/mongodb/lib/index.js'
import {registerArchiveReview} from './api/archive-review.js'
import {permitted} from './api/auth.js'
import {studyDatasetRows} from './web/src/lib/study-datasets.js'
const id='aaaaaaaaaaaaaaaaaaaaaaaa'
function setup(conflict=false){
 const doc={_id:new ObjectId(id),articles:[{_id:'a',questions:[{question_id:'q',question_index:4,question:'Original question',answer:'Truth'}]}],answers:[{_id:'answer',question_id:'q',platform:'chatgpt',answer:'Original answer',verdict:'correct',citations:[{url:'https://example.com/source'}]}],sources:[]}
 const routes={};let writes=0
 const db={collection:name=>{assert.equal(name,'archive_imports');return {findOne:async filter=>String(filter._id)===id?({...structuredClone(doc),_id:doc._id}):null,updateOne:async(filter,update)=>{
  assert.equal(String(filter._id),id);if(conflict)return {matchedCount:0}
  for(const [path,value] of Object.entries(update.$set)){const keys=path.split('.');let obj=doc;for(const k of keys.slice(0,-1))obj=obj[k];obj[keys.at(-1)]=value}
  doc.revision=(doc.revision??0)+1;writes++;return {matchedCount:1}
 }}}}
 const app=Object.fromEntries(['get','patch','post'].map(m=>[m,(p,fn)=>routes[`${m} ${p}`]=fn]))
 registerArchiveReview(app,{db,validVerdicts:()=>['correct','incorrect','partial']})
 async function request(method,path,body,params={}){const res={statusCode:200,status(n){this.statusCode=n;return this},attachment(){return this},json(value){this.body=value;return this}};await routes[`${method} ${path}`]({params:{id,...params},body,actor:{username:'test'}},res);return res}
 return {doc,request,writes:()=>writes}
}
test('archive answer edits persist only in the selected import and retain original evidence',async()=>{
 const s=setup();const path='/api/archive/:id/answers/:answerId'
 let r=await s.request('patch',path,{verdict:'incorrect',confidence:'not_confident',answer:'Corrected',note:'Review'},{answerId:'answer'})
 assert.equal(r.statusCode,200);assert.equal(s.doc.answers[0].answer_original,'Original answer');assert.equal(s.doc.answers[0].verdict,'incorrect');assert.equal(s.doc.updated_by,'test')
 await s.request('patch',path,{answer:'Corrected again'},{answerId:'answer'})
 assert.equal(s.doc.answers[0].answer_original,'Original answer')
 r=await s.request('get','/api/archive/:id/export.json');assert.equal(r.body.answers[0].answer,'Corrected again')
})
test('archive metadata and citation edits persist with stored question indexes',async()=>{
 const s=setup()
 assert.equal((await s.request('patch','/api/archive/:id/articles/:articleId/questions/:index',{question:'Revised',notes:'Saved',flagged:true},{articleId:'a',index:'4'})).statusCode,200)
 assert.equal(s.doc.articles[0].questions[0].question_original,'Original question')
 assert.equal((await s.request('post','/api/archive/:id/sources',[{url:'https://example.com/source',published_at:'2026-09-01',precision:'date'}])).statusCode,200)
 assert.equal(s.doc.sources[0].published_at,'2026-09-01')
 assert.equal((await s.request('patch','/api/archive/:id/articles/:articleId',{exclusive:true,published_at:'2026-09-01'},{articleId:'a'})).statusCode,200)
 assert.equal(s.doc.articles[0].exclusive,true)
})
test('archive rejects invalid edits, missing records, citation overwrite, and concurrent changes',async()=>{
 const s=setup(),path='/api/archive/:id/answers/:answerId'
 assert.equal((await s.request('patch',path,{verdict:'invented'},{answerId:'answer'})).statusCode,400)
 assert.equal((await s.request('patch',path,{citations:[]},{answerId:'answer'})).statusCode,409)
 assert.equal((await s.request('patch',path,{note:'x'},{answerId:'missing'})).statusCode,404)
 assert.equal((await s.request('post','/api/archive/:id/sources',[{url:'https://example.com/unknown',published_at:null}])).statusCode,404)
 assert.equal(s.writes(),0)
 const c=setup(true);assert.equal((await c.request('patch',path,{note:'x'},{answerId:'answer'})).statusCode,409);assert.equal(c.writes(),0)
})
test('archive review permissions match review roles without enabling archive deletion or ingestion',()=>{
 for(const role of ['admin','reviewer'])assert.equal(permitted(role,'PATCH',`/api/archive/${id}/answers/answer`),true)
 for(const role of ['viewer','collector'])assert.equal(permitted(role,'PATCH',`/api/archive/${id}/answers/answer`),false)
 assert.equal(permitted('reviewer','DELETE',`/api/archive/${id}`),false)
 assert.equal(permitted('reviewer','POST','/api/archive'),false)
})
const article=(grade,flagged=false)=>({_id:'a',url:'https://example.com/story',published_at:'2026-09-01T00:00:00Z',questions:[{question_id:'q',question:'Q?',flagged,runs:[{run_id:'r',platforms:{chatgpt:{_id:'same',answer:'Response',verdict:grade,asked_at:'2026-09-01T00:05:00Z',citations:[]}}}]}]})
const archive=(id,grade,stamp)=>({import:{id,uploaded_at:stamp},articles:[article(grade)]})
test('combined analysis deduplicates exports and prioritizes live and most recent archive edits',()=>{
 const archives=[archive('old','incorrect','2026-09-01'),archive('new','correct','2026-09-02')]
 assert.equal(studyDatasetRows([article('partial')],archives).length,1)
 assert.equal(studyDatasetRows([article('partial')],archives)[0].grade,'partial')
 assert.equal(studyDatasetRows([],archives,'archives')[0].grade,'correct')
 assert.equal(studyDatasetRows([],archives,'old')[0].grade,'incorrect')
 archives[0].import.updated_at='2026-09-03';assert.equal(studyDatasetRows([],archives,'archives')[0].grade,'incorrect')
 assert.equal(studyDatasetRows([article('correct',true)],archives).length,0)
 assert.equal(studyDatasetRows([],archives,'live').length,0)
})
