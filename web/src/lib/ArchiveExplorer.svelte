<script>
  import { API } from './api.js'
  import ArticleCard from './ArticleCard.svelte'
  import { formatDateTime } from './time.js'

  let imports = $state([])
  let expanded = $state({})
  let loaded = $state(false)
  let loadError = $state(null)
  let uploading = $state(false)
  let uploadError = $state(null)
  let deletingId = $state(null)

  async function refresh() {
    try {
      const res = await fetch(`${API}/api/archive`)
      if (!res.ok) throw new Error(`API returned ${res.status}`)
      imports = await res.json()
      loadError = null
    } catch (err) {
      loadError = err
    } finally {
      loaded = true
    }
  }
  refresh()

  // Parsed client-side first -- a malformed file gives an immediate, specific
  // error instead of a vague 400 from the server round trip.
  async function handleFile(event) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return

    uploading = true
    uploadError = null
    try {
      const text = await file.text()
      let parsed
      try {
        parsed = JSON.parse(text)
      } catch {
        throw new Error(`${file.name} is not valid JSON`)
      }
      const res = await fetch(`${API}/api/archive`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename: file.name, ...parsed })
      })
      if (!res.ok) {
        const detail = await res.json().catch(() => ({}))
        throw new Error(detail.error ?? (res.status === 413 ? 'This archive exceeds the upload size limit.' : `API returned ${res.status}`))
      }
      await refresh()
    } catch (err) {
      uploadError = err.message
    } finally {
      uploading = false
    }
  }

  async function removeImport(id) {
    deletingId = id
    try {
      const res = await fetch(`${API}/api/archive/${id}`, { method: 'DELETE' })
      if (!res.ok) {
        const detail = await res.json().catch(() => ({}))
        throw new Error(detail.error ?? `API returned ${res.status}`)
      }
      imports = imports.filter((i) => i.import.id !== id)
    } catch (err) {
      loadError = err
    } finally {
      deletingId = null
    }
  }

  const totalArticles = $derived(imports.reduce((n, i) => n + i.import.article_count, 0))
</script>

<section class="archive">
  <h2>Archive</h2>
  <p class="hint">
    Past exports — review and edit archived articles, questions, answers, and citation dates. Changes save to this archive only; the live dataset is unchanged.
  </p>

  <label class="upload">
    <input type="file" accept="application/json" onchange={handleFile} disabled={uploading} />
    {uploading ? 'Uploading…' : 'Upload an export (.json)'}
  </label>
  {#if uploadError}<p class="error">{uploadError}</p>{/if}

  {#if !loaded}
    <p class="status">Loading…</p>
  {:else if loadError}
    <p class="error">Couldn't load the archive: {loadError.message}</p>
  {:else if imports.length === 0}
    <p class="status">No archived exports yet.</p>
  {:else}
    <p class="status">{imports.length} import{imports.length === 1 ? '' : 's'} · {totalArticles} article{totalArticles === 1 ? '' : 's'}</p>

    {#each imports as entry (entry.import.id)}
      <section class="import-block">
        <div class="import-heading">
          <button type="button" class="expand" aria-expanded={!!expanded[entry.import.id]} aria-controls={`archive-${entry.import.id}`} onclick={() => expanded[entry.import.id] = !expanded[entry.import.id]}>
          <span class="expand-label">{expanded[entry.import.id] ? 'Close archive ▴' : 'Open archive ▾'}</span>
          <span>
          {entry.import.filename} — {entry.import.article_count} article{entry.import.article_count === 1 ? '' : 's'},
          uploaded {formatDateTime(entry.import.uploaded_at)}
          </span></button>
          <a href={`${API}/api/archive/${entry.import.id}/export.json`}>Download updated export</a>
          <button type="button" class="remove" disabled={deletingId === entry.import.id}
            onclick={(e) => { e.preventDefault(); removeImport(entry.import.id) }}>
            {deletingId === entry.import.id ? 'Removing…' : 'Remove import'}
          </button>
        </div>

        {#if expanded[entry.import.id]}
        <div id={`archive-${entry.import.id}`}>

        {#each entry.articles as article, index (`${entry.import.id}:${article._id ?? index}`)}
          <ArticleCard {article} archiveId={entry.import.id} onUpdated={refresh} onCitationSaved={refresh}/>
        {/each}

        </div>
        {/if}
      </section>
    {/each}
  {/if}
</section>

<style>
  .archive { width: 100%; }
  h2 { font-size: 1rem; margin: 0 0 0.4rem; }
  .hint { font-size: 0.8rem; color: var(--muted); line-height: 1.5; margin-bottom: 1rem; }
  .status { font-size: 0.8rem; color: var(--muted); }
  .error { font-size: 0.8rem; color: var(--danger); }

  .upload {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.5rem 0.9rem;
    margin-bottom: 1rem;
    font-size: 0.85rem;
    background: var(--accent);
    color: #fff;
    border-radius: 4px;
    cursor: pointer;
  }
  .upload input { display: none; }

  .import-block {
    margin: 0.9rem 0;
    padding: 0.7rem 0.9rem;
    border: 1px solid var(--line);
    border-radius: 6px;
  }
  .import-heading {
    font-size: 0.85rem;
    display: flex;
    align-items: baseline;
    gap: 0.6rem;
  }
  .expand { flex: 1; display: flex; flex-direction: column; gap: 6px; text-align: left; border: 0; background: none; color: var(--text); font: inherit; cursor: pointer; padding: 6px; overflow-wrap: anywhere; min-width: 0; }
  .expand-label { font-weight: 650; color: var(--accent); }
  .expand:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
  .remove {
    margin-left: auto;
    font: inherit;
    font-size: 0.72rem;
    color: var(--muted);
    background: none;
    border: 1px solid var(--line);
    padding: 0.15rem 0.5rem;
    cursor: pointer;
  }
  .remove:hover { color: var(--danger); border-color: var(--danger); }

</style>
