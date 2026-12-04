import {flatten,timeWindow} from './study.js'
import {articleIdentity,sourceCitationStatus} from '../../../source-match.mjs'
// Priority: live metadata/answers, then most recently edited/uploaded archive.
// Stable answer IDs deduplicate the same captured response across snapshots.
export function studyDatasetRows(live,archives,dataset='all') {
 const ordered=[...archives].sort((a,b)=>(Date.parse(b.import.updated_at??b.import.uploaded_at)||0)-(Date.parse(a.import.updated_at??a.import.uploaded_at)||0))
 const sets=dataset==='live'?[live]:dataset==='all'?[live,...ordered.map(e=>e.articles)]:dataset==='archives'?ordered.map(e=>e.articles):ordered.filter(e=>e.import.id===dataset).map(e=>e.articles)
 const questions=new Map(),answers=new Map()
 const questionKey=(a,q)=>JSON.stringify([String(a._id??articleIdentity(a.url)??a.url),String(q.question_id??q.question_index??q.question)])
 for(const articles of sets){
  for(const a of articles)for(const q of a.questions??[]){const key=questionKey(a,q);if(!questions.has(key))questions.set(key,{article:a,q})}
  for(const row of flatten(articles)){
   const qid=questionKey(row.article,row.q),owner=questions.get(qid)
   if(owner.q.flagged)continue
   const key=row.answer._id!=null?String(row.answer._id):JSON.stringify([qid,row.platform,row.answer.run_id??row.run.run_id??row.run.run_at,row.asked])
   if(answers.has(key))continue
   answers.set(key,{...row,id:key,qid,article:owner.article,q:owner.q,question:owner.q.question,
    bucket:timeWindow(owner.article.published_at,row.asked),cited:sourceCitationStatus(owner.article.url,row.answer.citations)})
  }
 }
 return [...answers.values()]
}
