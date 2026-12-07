import test from 'node:test'
import assert from 'node:assert/strict'
import {registerModelGrades} from './api/model-grades.js'
import {permitted} from './api/auth.js'

const article={_id:'art',questions:[{question_id:'q',question:'How much?',answer:'$6 billion'}]}
function setup(answer){
 const routes={},writes=[]
 const answers={
  find:()=>({sort:()=>({async *[Symbol.asyncIterator](){yield answer}})}),
  findOne:async()=>answer,
  updateOne:async(filter,update)=>{writes.push({filter,update});return {matchedCount:1}}}
 const articles={find:()=>({toArray:async()=>[article]}),findOne:async()=>article}
 registerModelGrades({get:(p,h)=>routes['GET '+p]=h,post:(p,h)=>routes['POST '+p]=h},{collection:n=>n==='answers'?answers:articles})
 const call=async(route,req)=>{let out,code=200;const res={status(c){code=c;return res},json(v){out=v}};await routes[route](req,res);return {code,out}}
 return {call,writes}
}
const base={_id:'0123456789abcdef01234567',article_id:'art',question_id:'q',answer:'About $6 billion',verdict:null}
async function pending(call){return (await call('GET /api/model-grades/pending',{query:{}})).out.items[0]}
const result=(item,verdict)=>({id:item.id,input_fingerprint:item.input_fingerprint,model:'m',verdict,confidence:'high',rationale:'r'})

test('a pending answer carries the rubric, and its grade is saved with provenance',async()=>{
 const {call,writes}=setup({...base}),item=await pending(call)
 assert.equal(item.messages.length,2);assert.ok(item.schema.properties.verdict)
 assert.deepEqual((await call('POST /api/model-grades',{body:{results:[result(item,'correct')]}})).out,{saved:1,skipped:0,invalid:0})
 assert.equal(writes[0].update.$set.verdict,'correct');assert.equal(writes[0].filter.verdict,null)
 assert.equal(writes[0].update.$set.judge.applied_verdict,'correct')
})
test('needs_review records the reason but leaves the grade empty',async()=>{
 const {call,writes}=setup({...base}),item=await pending(call)
 await call('POST /api/model-grades',{body:{results:[result(item,'needs_review')]}})
 assert.equal('verdict' in writes[0].update.$set,false)
})
test('a human grade or a changed answer is never overwritten',async()=>{
 const answer={...base},{call,writes}=setup(answer),item=await pending(call)
 answer.answer='edited';assert.equal((await call('POST /api/model-grades',{body:{results:[result(item,'correct')]}})).out.skipped,1)
 answer.answer=base.answer;answer.verdict='incorrect';assert.equal((await call('POST /api/model-grades',{body:{results:[result(item,'correct')]}})).out.skipped,1)
 assert.equal(writes.length,0)
})
test('only the collector actions needed are opened up',()=>{
 assert.ok(permitted('collector','GET','/api/model-grades/pending'));assert.ok(permitted('collector','POST','/api/model-grades'))
 assert.ok(!permitted('viewer','POST','/api/model-grades'));assert.ok(!permitted('reviewer','POST','/api/model-grades'))
})
