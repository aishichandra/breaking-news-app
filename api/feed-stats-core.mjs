// How the Feed stats page counts. Pure functions, so they can be tested without
// a database.
//
// A feed item is one article URL the pipeline saw, under the first feed it
// appeared in. Answers and grades come from the app itself: the live
// collections and the Archive tab, never from what the pipeline believes.

const PUBLISHERS = [
  ['nytimes.com', 'New York Times'], ['politico.com', 'Politico'], ['washingtonpost.com', 'Washington Post'],
  ['dowjones.io', 'Wall Street Journal'], ['bloomberg.com', 'Bloomberg'], ['cbsnews.com', 'CBS News'],
  ['nbcnews.com', 'NBC News'], ['404.feed.press', '404 Media'], ['404media.co', '404 Media'],
  ['propublica.org', 'ProPublica'], ['njspotlightnews.org', 'NJ Spotlight']
]

export const COUNTS = ['new_urls', 'exclusive', 'exclusivity_unknown', 'got_questions', 'got_answers',
  'answers', 'answers_graded', 'stories_with_a_grade', 'answers_ai_judged']

export function publisherOf(feed) {
  let host
  try { host = new URL(feed).hostname.toLowerCase() } catch { return 'Added by hand' }
  return PUBLISHERS.find(([domain]) => host === domain || host.endsWith(`.${domain}`))?.[1] ?? host.replace(/^www\./, '')
}

// Some feed addresses carry a private subscription key. It is never stored.
export function publicFeedUrl(feed) {
  try {
    const url = new URL(feed)
    url.username = url.password = ''
    for (const name of [...url.searchParams.keys()]) {
      if (/key|token|secret|auth|password|sig/i.test(name)) url.searchParams.delete(name)
    }
    return url.toString()
  } catch {
    return null
  }
}

// One entry per article URL: its unflagged questions' answers, gathered from
// the live data and every archive. An answer present in both counts once.
export function storiesByUrl({articles, answers, archives = []}, urlKey) {
  const stories = new Map()
  const add = (sourceArticles, sourceAnswers) => {
    const byQuestion = new Map()
    for (const article of sourceArticles) {
      const key = urlKey(article.url)
      const story = stories.get(key) ?? {questions: new Set(), answers: new Map()}
      stories.set(key, story)
      for (const question of article.questions ?? []) {
        if (question.flagged) continue
        story.questions.add(String(question.question_id))
        byQuestion.set(String(question.question_id), story)
      }
    }
    for (const answer of sourceAnswers) {
      const story = byQuestion.get(String(answer.question_id))
      const hasText = answer.has_response ?? Boolean(String(answer.answer ?? answer.response ?? '').trim())
      if (!story || !hasText) continue
      story.answers.set(String(answer._id), {graded: Boolean(answer.verdict), judged: Boolean(answer.judge)})
    }
  }
  add(articles, answers)
  for (const archive of archives) add(archive.articles ?? [], archive.answers ?? [])
  return stories
}

const zero = () => Object.fromEntries(COUNTS.map(name => [name, 0]))

function count(row, item, story) {
  const answers = story ? [...story.answers.values()] : []
  const graded = answers.filter(a => a.graded).length
  row.new_urls += 1
  row.exclusive += item.exclusive === true ? 1 : 0
  row.exclusivity_unknown += item.exclusive == null ? 1 : 0
  // Once the app has the article, only its unflagged questions count.
  row.got_questions += (story ? story.questions.size > 0 : item.has_questions) ? 1 : 0
  row.got_answers += answers.length ? 1 : 0
  row.answers += answers.length
  row.answers_graded += graded
  row.stories_with_a_grade += graded ? 1 : 0
  row.answers_ai_judged += answers.filter(a => a.judged).length
}

export function feedStats(items, stories) {
  const publishers = new Map()
  const totals = zero()
  const matched = new Set()
  for (const item of items) {
    const name = publisherOf(item.feed)
    if (!publishers.has(name)) publishers.set(name, {publisher: name, ...zero(), feeds: new Map()})
    const publisher = publishers.get(name)
    const feed = item.feed ?? '(added by hand)'
    if (!publisher.feeds.has(feed)) publisher.feeds.set(feed, {feed, ...zero()})
    const story = stories.get(item.url_key)
    if (story) matched.add(item.url_key)
    for (const row of [totals, publisher, publisher.feeds.get(feed)]) count(row, item, story)
  }
  const largestFirst = (a, b) => b.new_urls - a.new_urls
  return {
    totals,
    publishers: [...publishers.values()].sort(largestFirst)
      .map(p => ({...p, feeds: [...p.feeds.values()].sort(largestFirst)})),
    // Answered articles in the app that no feed item accounts for.
    unmatched_answered_stories: [...stories].filter(([key, s]) => s.answers.size && !matched.has(key)).length
  }
}
