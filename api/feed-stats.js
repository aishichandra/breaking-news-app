// POST /api/feed-items  the pipeline reports which feed each article URL came from.
// GET  /api/feed-stats  per-publisher and per-feed counts (see feed-stats-core.mjs).
//
// Feed items are their own collection: most URLs never get questions, so they
// must not become articles.
import {COUNTS, feedStats, publicFeedUrl, storiesByUrl} from './feed-stats-core.mjs'

const MAX_ITEMS = 500

export function cleanItem(raw, urlKey) {
  const url = typeof raw?.url === 'string' && /^https?:\/\//i.test(raw.url) && raw.url.length <= 2000 ? raw.url : null
  if (!url) throw new Error('Every item needs an http(s) url')
  const seen = new Date(raw.first_seen_at)
  if (typeof raw.first_seen_at !== 'string' || Number.isNaN(seen.getTime())) throw new Error('Every item needs a first_seen_at date')
  return {
    url_key: urlKey(url),
    url,
    feed: raw.feed == null ? null : publicFeedUrl(String(raw.feed).slice(0, 2000)),
    first_seen_at: seen,
    exclusive: typeof raw.exclusive === 'boolean' ? raw.exclusive : null,
    has_questions: raw.has_questions === true
  }
}

// Reports can arrive again or out of order (and from more than one history), so
// each field only ever moves one way: earliest sighting wins the feed, and
// "exclusive" / "has questions" are never taken back by a later unknown.
export function upsertItem(item) {
  const earlier = {$or: [{$eq: [{$type: '$first_seen_at'}, 'missing']}, {$lt: [item.first_seen_at, '$first_seen_at']}]}
  return {updateOne: {
    filter: {_id: item.url_key},
    update: [{$set: {
      url: {$ifNull: ['$url', {$literal: item.url}]},
      feed: {$cond: [{$or: [earlier, {$eq: [{$ifNull: ['$feed', null]}, null]}]},
        {$ifNull: [{$literal: item.feed}, '$feed']}, '$feed']},
      first_seen_at: {$cond: [earlier, item.first_seen_at, '$first_seen_at']},
      exclusive: {$cond: [{$or: [{$eq: ['$exclusive', true]}, {$eq: [item.exclusive, true]}]}, true,
        {$ifNull: [item.exclusive, {$ifNull: ['$exclusive', null]}]}]},
      has_questions: {$or: [{$eq: ['$has_questions', true]}, item.has_questions]}
    }}],
    upsert: true
  }}
}

function dayBound(value, endOfDay) {
  if (!value) return null
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(value)) throw new Error('Dates must be YYYY-MM-DD')
  const date = new Date(`${value}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z`)
  if (Number.isNaN(date.getTime())) throw new Error('Dates must be YYYY-MM-DD')
  return date
}

export function registerFeedStats(app, {db, urlKey}) {
  const items = db.collection('feed_items')

  app.post('/api/feed-items', async (req, res) => {
    let cleaned
    try {
      const list = req.body?.items
      if (!Array.isArray(list) || !list.length || list.length > MAX_ITEMS) throw new Error(`items must be an array of 1 to ${MAX_ITEMS}`)
      cleaned = list.map(item => cleanItem(item, urlKey))
    } catch (err) {
      return res.status(400).json({error: err.message})
    }
    try {
      await items.bulkWrite(cleaned.map(upsertItem), {ordered: true})
      res.json({ok: true, received: cleaned.length})
    } catch (err) {
      console.error(err)
      res.status(500).json({error: 'Could not store feed items'})
    }
  })

  app.get('/api/feed-stats', async (req, res) => {
    let from, to
    try {
      from = dayBound(req.query.from, false)
      to = dayBound(req.query.to, true)
    } catch (err) {
      return res.status(400).json({error: err.message})
    }
    try {
      const range = {...(from && {$gte: from}), ...(to && {$lte: to})}
      const [seen, articles, answers, archives, first] = await Promise.all([
        items.find(from || to ? {first_seen_at: range} : {}).toArray(),
        db.collection('articles').find({deleted_at: {$exists: false}},
          {projection: {url: 1, 'questions.question_id': 1, 'questions.flagged': 1}}).toArray(),
        db.collection('answers').aggregate([{$project: {question_id: 1, verdict: 1,
          judge: {$cond: [{$ifNull: ['$judge', false]}, true, false]},
          has_response: {$ne: [{$trim: {input: {$ifNull: ['$answer', '']}}}, '']}}}]).toArray(),
        db.collection('archive_imports').find({}, {projection: {
          'articles.url': 1, 'articles.questions.question_id': 1, 'articles.questions.flagged': 1,
          'answers._id': 1, 'answers.question_id': 1, 'answers.verdict': 1, 'answers.judge.verdict': 1,
          'answers.answer': 1, 'answers.response': 1}}).toArray(),
        items.find({}, {projection: {first_seen_at: 1}}).sort({first_seen_at: 1}).limit(1).toArray()
      ])
      const stories = storiesByUrl({articles, answers, archives}, urlKey)
      const stats = feedStats(seen.map(item => ({...item, url_key: item._id})), stories)
      // "Unmatched" only means something over all dates.
      if (from || to) delete stats.unmatched_answered_stories
      res.json({columns: COUNTS, first_seen_at: first[0]?.first_seen_at ?? null, ...stats})
    } catch (err) {
      console.error(err)
      res.status(500).json({error: 'Could not build feed stats'})
    }
  })
}
