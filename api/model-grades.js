// Grading by a model that runs outside this app (the pipeline's answer checker,
// using a local LLM). The app owns the rubric and does every database write:
//   GET  /api/model-grades/pending?limit=10  -> answers still to be graded
//   POST /api/model-grades  { results: [...] }
// Only empty grades are filled; a grade a person gave is never replaced.
import { ObjectId } from 'mongodb'
import { judgeInput, judgeRequest, judgeFingerprint, validateJudgment, JUDGE_VERSION } from './judge-core.mjs'

export function registerModelGrades(app, db, { onUpdate = () => {} } = {}) {
  const answers = db.collection('answers')
  const articles = db.collection('articles')

  app.get('/api/model-grades/pending', async (req, res) => {
    try {
      const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 10, 1), 50)
      const live = await articles
        .find({ deleted_at: null }, { projection: { questions: 1, snippet: 1, published_at: 1, updated_at: 1, deleted_at: 1 } })
        .toArray()
      const byId = new Map(live.map((a) => [String(a._id), a]))
      const questionIds = live.flatMap((a) => (a.questions ?? []).filter((q) => !q.flagged && q.answer?.trim()).map((q) => q.question_id))
      const cursor = answers
        .find({ article_id: { $in: live.map((a) => a._id) }, question_id: { $in: questionIds }, verdict: null, judge: null, deleted_at: null, answer: { $regex: '\\S' } })
        .sort({ run_at: -1 })
      const items = []
      for await (const answer of cursor) {
        let input
        try { input = judgeInput(answer, byId.get(String(answer.article_id))) } catch { continue }
        const request = judgeRequest(input)
        items.push({ id: String(answer._id), input_fingerprint: judgeFingerprint(input), messages: request.messages, schema: request.response_format.json_schema.schema })
        if (items.length === limit) break
      }
      res.json({ items })
    } catch (err) {
      console.error(err)
      res.status(500).json({ error: 'Failed to list answers to grade' })
    }
  })

  app.post('/api/model-grades', async (req, res) => {
    const results = req.body?.results
    if (!Array.isArray(results) || results.length > 50) return res.status(400).json({ error: 'results must be a list of at most 50' })
    const counts = { saved: 0, skipped: 0, invalid: 0 }
    try {
      for (const result of results) {
        let judgment
        try { judgment = validateJudgment(result) } catch { counts.invalid++; continue }
        if (!ObjectId.isValid(result.id) || typeof result.model !== 'string' || !result.model.trim()) { counts.invalid++; continue }
        const answer = await answers.findOne({ _id: new ObjectId(result.id) })
        if (!answer || answer.deleted_at || answer.verdict != null || answer.judge) { counts.skipped++; continue }
        let input
        try { input = judgeInput(answer, await articles.findOne({ _id: answer.article_id })) } catch { counts.skipped++; continue }
        // The answer or its reference changed while the model was working.
        if (judgeFingerprint(input) !== result.input_fingerprint) { counts.skipped++; continue }
        const now = new Date()
        const apply = judgment.verdict !== 'needs_review'
        const judge = { ...judgment, status: 'complete', model: result.model.slice(0, 100), rubric: JUDGE_VERSION, input_fingerprint: result.input_fingerprint, judged_at: now, reference_answer: input.expected_answer, ...(apply ? { applied_verdict: judgment.verdict, applied_at: now } : {}) }
        const fields = { judge, ...(apply ? { verdict: judgment.verdict, graded_at: now } : {}) }
        const saved = await answers.updateOne({ _id: answer._id, verdict: null, answer: answer.answer }, { $set: fields })
        if (saved.matchedCount) { counts.saved++; onUpdate(result.id, fields) } else counts.skipped++
      }
      res.json(counts)
    } catch (err) {
      console.error(err)
      res.status(500).json({ error: 'Failed to save model grades' })
    }
  })
}
