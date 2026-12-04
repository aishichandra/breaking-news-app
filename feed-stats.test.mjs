import test from 'node:test'
import assert from 'node:assert/strict'
import {feedStats, publicFeedUrl, publisherOf, storiesByUrl} from './api/feed-stats-core.mjs'
import {cleanItem} from './api/feed-stats.js'
import {permitted} from './api/auth.js'

const key = url => url

test('private feed keys are never stored', () => {
  assert.equal(publicFeedUrl('https://404.feed.press/private?key=abc123'), 'https://404.feed.press/private')
  assert.equal(publicFeedUrl('https://example.com/f?mod=1&token=x'), 'https://example.com/f?mod=1')
  const item = cleanItem({url: 'https://e.com/a', feed: 'https://404.feed.press/private?key=abc', first_seen_at: '2026-12-01T00:00:00Z'}, key)
  assert.ok(!JSON.stringify(item).includes('abc'))
  assert.equal(item.exclusive, null)
})

test('bad items are rejected', () => {
  assert.throws(() => cleanItem({url: 'javascript:1', first_seen_at: '2026-12-01T00:00:00Z'}, key))
  assert.throws(() => cleanItem({url: 'https://e.com/a'}, key))
})

test('publishers are recognised by host, not by a lookalike', () => {
  assert.equal(publisherOf('http://rss.politico.com/congress.xml'), 'Politico')
  assert.equal(publisherOf('https://feeds.content.dowjones.io/public/rss/RSSWSJD'), 'Wall Street Journal')
  assert.equal(publisherOf('https://notpolitico.com/x'), 'notpolitico.com')
  assert.equal(publisherOf(null), 'Added by hand')
})

test('live and archived answers count once; flagged and empty ones not at all', () => {
  const article = {url: 'https://e.com/a', questions: [{question_id: 'q1'}, {question_id: 'q2', flagged: true}]}
  const answers = [
    {_id: '1', question_id: 'q1', has_response: true, verdict: 'correct', judge: true},
    {_id: '2', question_id: 'q1', has_response: false},
    {_id: '3', question_id: 'q2', has_response: true, verdict: 'correct'}
  ]
  const archives = [{articles: [article], answers: [
    {_id: '1', question_id: 'q1', answer: 'same one', verdict: 'correct', judge: {}},
    {_id: '4', question_id: 'q1', answer: 'only archived'}]}]
  const stories = storiesByUrl({articles: [article], answers, archives}, key)
  const feed = 'https://feeds.bloomberg.com/politics/news.rss'
  const stats = feedStats([
    {url_key: 'https://e.com/a', feed, exclusive: true, has_questions: true},
    {url_key: 'https://e.com/b', feed, exclusive: null, has_questions: true}
  ], stories)
  assert.deepEqual(stats.totals, {new_urls: 2, exclusive: 1, exclusivity_unknown: 1, got_questions: 2, got_answers: 1,
    answers: 2, answers_graded: 1, stories_with_a_grade: 1, answers_ai_judged: 1})
  assert.equal(stats.publishers[0].publisher, 'Bloomberg')
  assert.equal(stats.publishers[0].feeds.length, 1)
  assert.equal(stats.unmatched_answered_stories, 0)
})

test('the collector may report feed items; viewers may not', () => {
  assert.ok(permitted('collector', 'POST', '/api/feed-items'))
  assert.ok(!permitted('viewer', 'POST', '/api/feed-items'))
  assert.ok(!permitted('reviewer', 'POST', '/api/feed-items'))
})
