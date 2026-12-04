<script>
  import { API } from './api.js'

  const COLUMNS = [
    { key: 'new_urls', label: 'New URLs' },
    { key: 'exclusive', label: 'Exclusive' },
    { key: 'exclusivity_unknown', label: 'Exclusivity unknown' },
    { key: 'got_questions', label: 'Got questions' },
    { key: 'got_answers', label: 'Got answers' },
    { key: 'answers', label: 'Answers' },
    { key: 'answers_graded', label: 'Graded answers' },
    { key: 'stories_with_a_grade', label: 'Stories with a grade' },
    { key: 'answers_ai_judged', label: 'AI judged' }
  ]

  let from = $state('')
  let to = $state('')
  let data = $state(null)
  let error = $state(null)
  let loading = $state(false)
  let open = $state({})

  let latest = 0
  async function load() {
    const request = ++latest
    loading = true
    const query = new URLSearchParams()
    if (from) query.set('from', from)
    if (to) query.set('to', to)
    try {
      const res = await fetch(`${API}/api/feed-stats?${query}`)
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body.error ?? `API returned ${res.status}`)
      if (request !== latest) return
      data = body
      error = null
    } catch (err) {
      if (request === latest) error = err.message
    } finally {
      if (request === latest) loading = false
    }
  }
  load()

  const shortFeed = (feed) => feed.replace(/^https?:\/\/(www\.)?/, '')
  const gradedShare = (row) => (row.answers ? `${Math.round((100 * row.answers_graded) / row.answers)}%` : '—')

  // Spreadsheet programs run a cell starting with = + - @ as a formula.
  const cell = (value) => {
    const text = String(value)
    return `"${(/^[=+\-@]/.test(text) ? `'${text}` : text).replaceAll('"', '""')}"`
  }

  function download() {
    const rows = [['Publisher', 'Feed', ...COLUMNS.map((c) => c.label)]]
    for (const p of data.publishers) {
      for (const f of p.feeds) rows.push([p.publisher, f.feed, ...COLUMNS.map((c) => f[c.key])])
    }
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([rows.map((r) => r.map(cell).join(',')).join('\n')], { type: 'text/csv' }))
    link.download = `feed-stats${from ? `-from-${from}` : ''}${to ? `-to-${to}` : ''}.csv`
    link.click()
    URL.revokeObjectURL(link.href)
  }
</script>

<section>
  <h2>Feed stats</h2>
  <p class="note">
    Each article URL counts once, under the first feed it appeared in. Answers include every platform, model and
    re-ask, from both live data and the Archive. Flagged questions are left out. Dates are when the URL was first seen (UTC).
  </p>

  <div class="controls">
    <label>From <input type="date" bind:value={from} onchange={load} /></label>
    <label>To <input type="date" bind:value={to} onchange={load} /></label>
    <button type="button" onclick={load} disabled={loading}>{loading ? 'Loading…' : 'Refresh'}</button>
    <button type="button" onclick={download} disabled={!data?.publishers.length}>Download CSV</button>
  </div>

  {#if error}<p class="error">Couldn't load feed stats: {error}</p>{/if}

  {#if data && !data.publishers.length}
    <p class="note">No feed records for these dates.</p>
  {:else if data}
    <div class="scroll">
      <table>
        <thead>
          <tr>
            <th scope="col">Publisher / feed</th>
            {#each COLUMNS as column (column.key)}<th scope="col">{column.label}</th>{/each}
            <th scope="col">% graded</th>
          </tr>
        </thead>
        <tbody>
          {#each data.publishers as p (p.publisher)}
            <tr>
              <th scope="row">
                <button type="button" class="expand" aria-expanded={!!open[p.publisher]} onclick={() => (open[p.publisher] = !open[p.publisher])}>
                  {open[p.publisher] ? '▾' : '▸'} {p.publisher}
                </button>
              </th>
              {#each COLUMNS as column (column.key)}<td>{p[column.key].toLocaleString()}</td>{/each}
              <td>{gradedShare(p)}</td>
            </tr>
            {#if open[p.publisher]}
              {#each p.feeds as f (f.feed)}
                <tr class="feed">
                  <th scope="row">{shortFeed(f.feed)}</th>
                  {#each COLUMNS as column (column.key)}<td>{f[column.key].toLocaleString()}</td>{/each}
                  <td>{gradedShare(f)}</td>
                </tr>
              {/each}
            {/if}
          {/each}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Total</th>
            {#each COLUMNS as column (column.key)}<td>{data.totals[column.key].toLocaleString()}</td>{/each}
            <td>{gradedShare(data.totals)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
    {#if data.first_seen_at}<p class="note">Feed records start {new Date(data.first_seen_at).toISOString().slice(0, 10)}.</p>{/if}
    {#if data.unmatched_answered_stories}
      <p class="note">{data.unmatched_answered_stories} answered article(s) in the app have no feed record, so they aren't counted here.</p>
    {/if}
  {/if}
</section>

<style>
  .note { color: var(--muted); font-size: 0.85rem; max-width: 70ch; }
  .controls { display: flex; flex-wrap: wrap; gap: 0.75rem; align-items: center; margin: 1rem 0; font-size: 0.85rem; }
  .controls input, .controls button { font: inherit; }
  .error { color: var(--danger); }
  .scroll { overflow-x: auto; }
  table { border-collapse: collapse; width: 100%; font-size: 0.85rem; font-variant-numeric: tabular-nums; }
  th, td { padding: 0.45rem 0.6rem; border-bottom: 1px solid var(--line); text-align: right; vertical-align: bottom; }
  th:first-child { text-align: left; }
  thead th { color: var(--muted); font-weight: 550; }
  tbody th { font-weight: 550; }
  tfoot th, tfoot td { font-weight: 650; border-top: 2px solid var(--line); }
  .feed th, .feed td { color: var(--muted); font-weight: 400; }
  .feed th { padding-left: 1.8rem; overflow-wrap: anywhere; }
  .expand { font: inherit; background: none; border: 0; padding: 0; cursor: pointer; color: var(--text); }
</style>
