import test from 'node:test'
import assert from 'node:assert/strict'
import {publisherCitationStatus,comparisonMetric,channelMetrics,platformMetrics} from './web/src/lib/study.js'
const row=(qid,channel,grade='correct',bucket='first',variant='Original')=>({qid,channel,grade,bucket,variant,platform:channel==='Browser'?'chatgpt':'gpt4o-web-search',article:{url:'https://example.com/story'},answer:{citations:[{url:'https://example.com/another'}]},cited:false})
test('publisher coverage distinguishes another article, subdomain, invalid URLs and duplicate citations',()=>{
 assert.equal(publisherCitationStatus('https://www.example.com/story',[{url:'https://example.com/another'}]),true)
 assert.equal(publisherCitationStatus('https://example.com/story',[{url:'https://other.example.com/story'},{url:'https://example.com.evil.test'}]),false)
 assert.equal(publisherCitationStatus('bad',[]),null)
 assert.equal(publisherCitationStatus('https://example.com',null),false)
 assert.equal(comparisonMetric([row('q','Browser')],'publisher').pct,100)
 assert.equal(comparisonMetric([row('q','Browser')],'source').pct,0)
})
test('channel comparison matches eligible questions within interval and prompt version',()=>{
 const rows=[row('q','Browser'),row('q','API','incorrect'),row('x','Browser'),row('x','API','correct','30m'),row('q','API','correct','first','Recent news'),row('z','Browser'),row('z','API',null)]
 const result=channelMetrics(rows,'accuracy')
 assert.equal(result.cohort,1)
 assert.deepEqual(result.channels.map(m=>[m.n,m.d]),[[1,1],[0,1]])
 assert.equal(channelMetrics(rows,'accuracy','Recent news').cohort,0)
 assert.equal(channelMetrics([],'accuracy').channels[0].pct,null)
})
test('platform metrics keep ungraded answers out of accuracy denominator',()=>{
 const metrics=platformMetrics([row('a','Browser'),row('b','Browser',null),row('c','API','partial')],'accuracy')
 assert.equal(metrics.find(m=>m.platform==='chatgpt').missing,1)
 assert.equal(metrics.find(m=>m.platform==='gpt4o-web-search').pct,0)
})
