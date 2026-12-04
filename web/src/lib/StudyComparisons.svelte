<script>
 import {WINDOWS,platformMetrics,comparisonMetric,channelMetrics,labelOf,channelOf,variantOf} from './study.js'
 let {rows=[],view='source',commonFilters}=$props()
 let variant=$state('Original'),channel=$state('All'),kind=$state('accuracy')
 const selected=$derived(rows.filter(r=>r.variant===variant&&(view==='channels'||channel==='All'||r.channel===channel)))
 const metricKind=$derived(view==='channels'?kind:view)
 const platforms=$derived(platformMetrics(selected,metricKind))
 const summary=$derived(comparisonMetric(selected,metricKind))
 const paired=$derived(channelMetrics(selected,metricKind,variant))
 const titles={source:'Original articles cited',publisher:'Original domain / publisher cited',accuracy:'Accuracy over time',channels:'API vs browser'}
 const percent=m=>m.pct===null?'—':`${m.pct}%`
 const count=m=>`${m.n} / ${m.d}`
</script>
<section aria-label={titles[view]}>
 <h3>{titles[view]}</h3>
 <div class="filters">
 {@render commonFilters?.()}
 <label>Question version<select bind:value={variant}><option>Original</option><option>Recent news</option></select></label>
 {#if view!=='channels'}<label>Responses<select bind:value={channel}><option value="All">Browser + API</option><option>Browser</option><option>API</option></select></label>{:else}<label>Measure<select bind:value={kind}><option value="accuracy">Accuracy</option><option value="source">Original article cited</option><option value="publisher">Original publisher cited</option></select></label>{/if}
 </div>
 <p>{#if metricKind==='accuracy'}Accuracy is the percentage of graded answers marked Correct. Partial and other grades count as non-correct; ungraded responses are excluded.{:else if metricKind==='source'}A match requires the original article URL, ignoring tracking parameters, fragments, www, and trailing slashes. Meaningful query parameters are preserved.{:else}Publisher means the same hostname as the original article, ignoring www. Other subdomains and related publisher domains are not combined.{/if}</p>
 {#if metricKind!=='accuracy'}<p>Rates use captured citations; an answer with no captured citations counts as not citing the source. Invalid original URLs are excluded. Each response counts once, even with repeated citations. No-search configurations are included and labeled.</p>{/if}
 {#if !selected.length}<p class="empty">No captured responses for these filters.</p>
 {:else if view==='channels'}
 <p>Matched question–interval pairs: <strong>{paired.cohort}</strong>. Only pairs with eligible responses in both channels count. Rates are response-weighted across configurations, not model-matched; different models and search settings may affect the comparison.</p>
 <div class="cards">{#each paired.channels as item}<article><h4>{item.channel}</h4><strong class="rate">{percent(item)}</strong><p>{count(item)} eligible responses</p></article>{/each}</div>
 <div class="table-wrap"><table><caption>Channel comparison by time after publication</caption><thead><tr><th>Interval</th><th>Matched pairs</th><th>Browser</th><th>API</th></tr></thead><tbody>{#each WINDOWS as window}{@const result=channelMetrics(selected.filter(r=>r.bucket===window.id),metricKind,variant)}<tr><th>{window.label}</th><td>{result.cohort}</td>{#each result.channels as m}<td>{percent(m)} <small>{count(m)}</small></td>{/each}</tr>{/each}</tbody></table></div>
 {:else}
 <p><strong>{percent(summary)}</strong> overall · {count(summary)} eligible responses · {summary.missing} excluded {metricKind==='accuracy'?'as ungraded':'for an invalid original URL'}.</p>
 {#if view==='accuracy'}
 <div class="table-wrap"><table><caption>Correct / graded responses by time after publication</caption><thead><tr><th>Time after publication</th><th>Accuracy</th><th>Correct / graded</th><th>Ungraded</th></tr></thead><tbody>{#each WINDOWS as window}{@const m=comparisonMetric(selected.filter(r=>r.bucket===window.id),'accuracy')}<tr><th>{window.label}</th><td><span class="bar" style:width={`${m.pct??0}%`}></span>{percent(m)}</td><td>{count(m)}</td><td>{m.missing}</td></tr>{/each}</tbody></table></div>
 <p>Each interval may contain different questions and models; this describes observed responses, not a fixed cohort’s improvement. Unknown or pre-publication timestamps appear separately.</p>
 {/if}
 <div class="table-wrap"><table><caption>{view==='accuracy'?'Accuracy':'Citation coverage'} by configuration</caption><thead><tr><th>Platform / configuration</th><th>Channel</th><th>Rate</th><th>{view==='accuracy'?'Correct / graded':'Citing / eligible'}</th><th>Excluded</th></tr></thead><tbody>{#each platforms as item}<tr><th>{labelOf(item.platform)}<small>{item.platform} · {variantOf(item.platform)}</small></th><td>{channelOf(item.platform)}</td><td>{percent(item)}</td><td>{count(item)}</td><td>{item.missing}</td></tr>{/each}</tbody></table></div>
 {/if}
</section>
<style>
 h3{font:500 23px Georgia,serif}h4{margin:0 0 12px}.filters{display:flex;gap:20px;flex-wrap:wrap}label{font-size:12px;color:var(--muted)}select{display:block;margin-top:7px;padding:9px;border:1px solid var(--line);border-radius:5px;background:var(--card);color:var(--text);font:inherit}p{color:var(--muted);font-size:12px;line-height:1.7}.table-wrap{overflow:auto;margin:24px 0}table{width:100%;border-collapse:collapse;font-size:13px}caption{text-align:left;font-weight:600;padding-bottom:12px}th,td{text-align:left;border-bottom:1px solid var(--line);padding:12px;min-width:100px}th{font-weight:500}small{display:block;color:var(--muted);font-size:10px;margin-top:5px}.bar{display:block;height:4px;max-width:120px;background:#739c89;margin-bottom:5px}.cards{display:flex;gap:20px;flex-wrap:wrap}.cards article{flex:1;min-width:180px;padding:20px;border:1px solid var(--line);border-radius:8px;background:var(--card)}.rate{font-size:30px;font-weight:500}.empty{padding:30px;border:1px dashed var(--line)}
</style>
