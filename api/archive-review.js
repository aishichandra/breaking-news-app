import {ObjectId} from 'mongodb'
import {confidenceUpdate} from './confidence.js'
import {cleanManualCitations} from './normalize.js'
const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status})}
const text=(value,name)=>{if(typeof value!=='string')fail(`${name} must be text`);return value.trim()}
const date=(value,name)=>{if(value===null||value==='')return null;if(typeof value!=='string'||!Number.isFinite(Date.parse(value)))fail(`${name} must be a valid date`);return value}
export function registerArchiveReview(app,{db,validVerdicts}) {
 const imports=db.collection('archive_imports')
 function route(path,edit,method='patch'){
  app[method](path,async(req,res)=>{
   try{
    if(!ObjectId.isValid(req.params.id))fail('Invalid archive id')
    const doc=await imports.findOne({_id:new ObjectId(req.params.id)})
    if(!doc)fail('Archive not found',404)
    const {set,result}=edit(doc,req)
    if(!Object.keys(set).length)fail('No recognised fields to update')
    const saved=await imports.updateOne({_id:doc._id,revision:doc.revision??{$exists:false}},{$set:{...set,updated_at:new Date(),updated_by:req.actor?.username??null},$inc:{revision:1}})
    if(!saved.matchedCount)fail('Archive changed; refresh and try again',409)
    res.json({ok:true,...result})
   }catch(err){if(!err.status)console.error(err);res.status(err.status??500).json({error:err.status?err.message:'Could not save archive changes'})}
  })
 }
 route('/api/archive/:id/answers/:answerId',(doc,req)=>{
  const index=doc.answers.findIndex(a=>String(a._id)===req.params.answerId)
  if(index<0)fail('Archived answer not found',404)
  const old=doc.answers[index],body=req.body??{},changes={}
  if('verdict' in body){if(body.verdict!==null&&!validVerdicts().includes(body.verdict))fail('Invalid verdict');changes.verdict=body.verdict;changes.graded_at=body.verdict?new Date():null}
  if('note' in body)changes.note=body.note===null?null:text(body.note,'note')||null
  try{Object.assign(changes,confidenceUpdate(body,old.verdict))}catch(e){fail(e.message)}
  if('answer' in body){changes.answer=text(body.answer,'answer');changes.answer_edited_at=new Date();if(old.answer_original===undefined)changes.answer_original=old.answer??old.response??'';if(old.judge)changes.judge={...old.judge,status:'stale'}}
  if('citations' in body){if(!Array.isArray(body.citations))fail('citations must be an array');if(old.citations?.length)fail('Existing citations cannot be overwritten',409);try{changes.citations=cleanManualCitations(body.citations)}catch(e){fail(e.message)}}
  return {set:Object.fromEntries(Object.entries(changes).map(([k,v])=>[`answers.${index}.${k}`,v])),result:changes}
 })
 const articleIndex=(doc,id)=>{const i=doc.articles.findIndex(a=>String(a._id)===id);if(i<0)fail('Archived article not found',404);return i}
 route('/api/archive/:id/articles/:articleId',(doc,req)=>{
  const i=articleIndex(doc,req.params.articleId),body=req.body??{},changes={}
  for(const k of ['published_at','updated_at'])if(k in body)changes[k]=date(body[k],k)
  if('snippet' in body)changes.snippet=text(body.snippet,'snippet')
  if('exclusive' in body){if(typeof body.exclusive!=='boolean')fail('exclusive must be boolean');changes.exclusive=body.exclusive;changes.exclusive_at=body.exclusive?new Date():null}
  return {set:Object.fromEntries(Object.entries(changes).map(([k,v])=>[`articles.${i}.${k}`,v]))}
 })
 route('/api/archive/:id/articles/:articleId/questions/:index',(doc,req)=>{
  const ai=articleIndex(doc,req.params.articleId),questions=doc.articles[ai].questions??[]
  const qi=questions.findIndex((q,i)=>String(q.question_index??i)===req.params.index)
  if(qi<0)fail('Archived question not found',404)
  const body=req.body??{},changes={}
  for(const k of ['question','answer','notes'])if(k in body){changes[k]=text(body[k],k);if(k==='question'&&!changes[k])fail('Question cannot be empty')}
  for(const k of ['question','answer'])if(k in changes){if(questions[qi][`${k}_original`]===undefined)changes[`${k}_original`]=questions[qi][k]??'';changes[`${k}_edited_at`]=new Date()}
  for(const k of ['answerable_from_snippet','answerable_from_history'])if(k in body){if(![null,'yes','no'].includes(body[k]))fail(`Invalid ${k}`);changes[k]=body[k]}
  if('flagged' in body){if(typeof body.flagged!=='boolean')fail('flagged must be boolean');changes.flagged=body.flagged;changes.flagged_at=body.flagged?new Date():null}
  if('notes' in changes)changes.notes_at=new Date()
  return {set:Object.fromEntries(Object.entries(changes).map(([k,v])=>[`articles.${ai}.questions.${qi}.${k}`,v]))}
 })
 route('/api/archive/:id/sources',(doc,req)=>{
  if(!Array.isArray(req.body)||!req.body.length)fail('sources must be a non-empty array')
  const sources=[...(doc.sources??[])]
  for(const item of req.body){
   let url;try{url=new URL(item?.url)}catch{fail('Invalid source URL')}
   if(!['http:','https:'].includes(url.protocol))fail('Invalid source URL')
   const published=date(item.published_at,'published_at')
   if(published!==null&&!['date','datetime'].includes(item.precision))fail('Invalid date precision')
   if(!doc.answers.some(a=>a.citations?.some(c=>c.url===item.url)))fail('Citation not found in this archive',404)
   const i=sources.findIndex(s=>s.url===item.url)
   const source={...(i<0?{}:sources[i]),url:item.url,published_at:published,precision:published===null?null:item.precision,method:'manual',resolved_at:new Date()}
   if(i<0)sources.push(source);else sources[i]=source
  }
  return {set:{sources}}
 },'post')
 app.get('/api/archive/:id/export.json',async(req,res)=>{
  try{
   if(!ObjectId.isValid(req.params.id))return res.status(400).json({error:'Invalid archive id'})
   const doc=await imports.findOne({_id:new ObjectId(req.params.id)})
   if(!doc)return res.status(404).json({error:'Archive not found'})
   res.attachment(`archive-${req.params.id}.json`).json({articles:doc.articles,answers:doc.answers,sources:doc.sources??[]})
  }catch(err){console.error(err);res.status(500).json({error:'Could not export archive'})}
 })
}
