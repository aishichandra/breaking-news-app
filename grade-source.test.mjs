import test from 'node:test'
import assert from 'node:assert/strict'
import {aiVerdict,humanVerdict} from './grade-source.mjs'
const at='2026-12-07T16:22:00.000Z'
const judge={verdict:'correct',status:'complete',applied_at:at}

test('a model grade is not shown as a human one',()=>{
 const a={verdict:'correct',graded_at:new Date(at),judge}
 assert.equal(humanVerdict(a),null);assert.equal(aiVerdict(a),'correct')
})
test('grading by hand, even with the same verdict, makes it human and keeps the AI view',()=>{
 const a={verdict:'correct',graded_at:'2026-12-07T18:00:00.000Z',judge}
 assert.equal(humanVerdict(a),'correct');assert.equal(aiVerdict(a),'correct')
})
test('answers without a model grade are unchanged',()=>{
 assert.equal(humanVerdict({verdict:'partial'}),'partial');assert.equal(humanVerdict({}),null);assert.equal(aiVerdict({}),null)
})
