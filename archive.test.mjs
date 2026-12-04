import test from 'node:test'
import assert from 'node:assert/strict'
import {joinAnswers} from './api/archive.js'
const articles=[{_id:'a',url:'https://example.com/story',questions:[{question_id:'q',question:'What happened?'},{question_id:'empty',question:'Unanswered?'}]}]
test('archive preserves response runs and joins only snapshot citation dates',()=>{
 const answers=[{_id:'one',question_id:'q',platform:'chatgpt',run_id:'r1',run_at:'2026-09-01T00:00:00Z',answer:'First',citations:[{url:'https://example.com/source'}]},
 {_id:'two',question_id:'q',platform:'chatgpt',run_id:'r2',run_at:'2026-09-01T01:00:00Z',answer:'Second'},
 {_id:'three',question_id:'q',platform:'claude',run_id:'r2',run_at:'2026-09-01T01:00:00Z',response:'Legacy response'}]
 const original=JSON.stringify({articles,answers})
 const result=joinAnswers(articles,answers,[{url:'https://example.com/source',published_at:'2026-08-31',precision:'date'}])
 const q=result[0].questions[0]
 assert.equal(q.answers_loaded,true)
 assert.equal(q.runs.length,2)
 assert.equal(q.runs[0].platforms.chatgpt.answer,'First')
 assert.equal(q.runs[1].platforms.chatgpt.answer,'Second')
 assert.equal(q.runs[1].platforms.claude.answer,'Legacy response')
 assert.equal(q.runs[0].platforms.chatgpt.citations[0].source_precision,'date')
 assert.equal(q.runs[0].platforms.chatgpt.citations[0].source_published_at,'2026-08-31')
 assert.equal(result[0].questions[1].runs.length,0)
 assert.equal(JSON.stringify({articles,answers}),original)
})
test('archive retains duplicate platform captures and handles missing run metadata',()=>{
 const answers=[1,2].map(i=>({_id:String(i),question_id:'q',platform:'chatgpt',answer:String(i)}))
 const q=joinAnswers(articles,answers)[0].questions[0]
 assert.equal(q.runs.length,2)
 assert.deepEqual(q.runs.map(r=>r.platforms.chatgpt.answer),['1','2'])
})
