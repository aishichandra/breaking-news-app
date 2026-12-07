<script>
  import {PLATFORM_NAMES,GROUP_OF,answerLabel,SYMBOL,VERDICTS} from './verdicts.js'
  import {channelRuns,visibleQuestionWindows} from './channel-runs.js'
  import {aiVerdict,humanVerdict} from '../../../grade-source.mjs'
  let {question="",runs=[],publishedAt=null,verdicts={}}=$props()
  const windows = $derived(visibleQuestionWindows(channelRuns(runs,'All',publishedAt),question).filter(window=>PLATFORM_NAMES.some(name=>window.platforms[name]?.answer || window.platforms[name]?.has_response)))
  const progression = $derived([
    {label:'Browser',channel:'Browser'},
    {label:'API',channel:'API'}
  ].map(group=>({
    channel:group.label,
    steps:windows
      .map(window=>({
        id:window.run_id,
        label:window.label,
        answers:PLATFORM_NAMES.filter(name=>(GROUP_OF[name]==='interface'?'Browser':'API')===group.channel && (window.platforms[name]?.answer || window.platforms[name]?.has_response)).map(name=>{
          const answer=window.platforms[name]
          const marks=verdicts[String(answer.run_id)]
          const human=marks&&Object.hasOwn(marks,name)?marks[name]:humanVerdict(answer)
          const verdict=human??aiVerdict(answer)
          // needs_review is the model saying it could not decide: shown as ungraded.
          const graded=verdict==='needs_review'?null:verdict
          return {name,verdict:graded,byAi:!human&&!!graded,cited:answer.original_source_cited===true,label:answerLabel(name,answer)}
        })
      }))
  })))

</script>

{#snippet gradeChip(answer,label)}
  {@const description=`${answer.label} — ${label} — ${answer.verdict ? `${answer.verdict} (${answer.byAi ? 'AI' : 'human'})` : 'ungraded'}${answer.cited ? ' — cited the original article' : ''}`}
  <span class="chip" class:ungraded={!answer.verdict} class:ai={answer.byAi} class:cited={answer.cited}
    style={answer.verdict ? `--chip-color: ${VERDICTS().find((v) => v.value === answer.verdict)?.color ?? 'var(--muted)'}` : ''}
    title={description} aria-label={description}
  >{answer.verdict ? SYMBOL()[answer.verdict] : '·'}</span>
{/snippet}

            <span class="channel-summaries">
              <span class="summary-grid" style:grid-template-columns={`3.5rem repeat(${Math.max(windows.length,1)}, minmax(12rem, 1fr))`}>
              {#if windows.length}
                <span class="channel-summary time-header">
                  <span class="channel-label">Time</span>
                  {#each windows as window (window.run_id)}<span class="when">{window.label}</span>{/each}
                </span>
              {/if}
              {#each progression as group (group.channel)}
                <span class="channel-summary">
                  <span class="channel-label">{group.channel}</span>
                  <span class="progress">
                    {#each group.steps as step (step.id)}
                      <span class="step">
                        {#if !step.answers.length}<span class="empty-channel">No captured response</span>
                        {:else if group.channel==='API'}
                          <span class="api-summary-matrix">
                            <span></span><span class="matrix-heading">Original</span><span class="matrix-heading">Recent</span>
                            {#each [{label:'Search',search:true},{label:'No search',search:false}] as row}
                              <span class="matrix-heading row-heading">{row.label}</span>
                              {#each [false,true] as recent}
                                <span class="grades matrix-cell">
                                  {#each step.answers.filter(a=>(!a.name.includes('-no-search'))===row.search&&a.name.endsWith('-recent-news')===recent) as answer (answer.name)}
                                    {@render gradeChip(answer,step.label)}
                                  {:else}<span class="empty-channel" title="No captured response">—</span>{/each}
                                </span>
                              {/each}
                            {/each}
                          </span>
                        {:else}
                          <span class="grades">{#each step.answers as answer (answer.name)}{@render gradeChip(answer,step.label)}{/each}</span>
                        {/if}
                      </span>
                    {:else}<span class="empty-channel">No responses yet</span>{/each}
                  </span>
                </span>
              {/each}
              </span>
            </span>
<style>
  .channel-summaries { display:block; max-width:100%; overflow-x:auto; margin-top:0.55rem; padding-bottom:0.2rem; }
  .summary-grid { display:grid; gap:0; }
  .channel-summary { display:grid; grid-template-columns:subgrid; grid-column:1 / -1; }
  .channel-label { font-size:0.7rem; font-weight:650; color:var(--muted); padding:0.65rem 0.3rem; background:var(--card); border-bottom:1px solid var(--line); }
  .progress { display:contents; }
  .step { display:flex; flex-direction:column; gap:0.35rem; min-width:0; padding:0.65rem; background:var(--card); border-left:1px solid var(--line); border-bottom:1px solid var(--line); }
  .when { padding:0.5rem 0.65rem; border-left:1px solid var(--line); border-bottom:1px solid var(--line); background:var(--card); font-size:0.65rem; font-weight:650; color:var(--muted); font-variant-numeric:tabular-nums; }
  .time-header .channel-label { padding-top:0.5rem; padding-bottom:0.5rem; font-size:0.65rem; }
  .grades { display:flex; flex-wrap:wrap; gap:3px; }
  .api-summary-matrix { display:grid; grid-template-columns:auto minmax(3.7rem,1fr) minmax(3.7rem,1fr); border:1px solid var(--line); border-radius:3px; }
  .matrix-heading { padding:0.25rem 0.35rem; font-size:0.61rem; color:var(--muted); font-weight:500; }
  .row-heading { border-top:1px solid var(--line); }
  .matrix-cell { padding:0.3rem; border-left:1px solid var(--line); border-top:1px solid var(--line); min-height:1.6rem; align-items:center; }
  .empty-channel { font-size:0.7rem; color:var(--muted); }

  .chip {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 1.05rem;
    height: 1.05rem;
    font-size: 0.68rem;
    line-height: 1;
    color: #fff;
    background: var(--muted);
  }

  .chip.ungraded { color: var(--muted); background: var(--line); }
  .chip:not(.ungraded) { background: var(--chip-color); }
  /* Human grades are solid; AI grades are pale with a dashed edge. */
  .chip.ai:not(.ungraded) { color: var(--chip-color); background: color-mix(in srgb, var(--chip-color) 14%, #fff); border: 1px dashed var(--chip-color); box-sizing: border-box; }
  .chip.cited { outline: 2px solid #5b9cf2; outline-offset: 1px; }
  .grades { padding: 3px; gap: 7px; }

</style>
