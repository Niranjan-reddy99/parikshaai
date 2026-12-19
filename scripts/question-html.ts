/**
 * Shared pieces of the static question pages: paper pages (generate-paper-pages.ts)
 * and topic pages (generate-topic-pages.ts). One quiz card, one script and one
 * stylesheet, so both kinds of page look and behave the same.
 */
import { esc } from './static-page';

export type Letter = 'A' | 'B' | 'C' | 'D';

/** One solved question, as the backend's /meta/paper-pages and /meta/topic-pages return it. */
export interface Sample {
  question_number: number | null;
  subject: string | null;
  topic: string | null;
  question_text: string;
  options: Record<Letter, string>;
  answer: Letter;
  explanation: string;
  unofficial: boolean;
}

// The first call after a backend restart builds the data from the whole question
// bank, which can take a while; later calls are served from the backend's cache.
export const FETCH_TIMEOUT_MS = 120_000;

export async function fetchJson<T>(url: string, attempt = 1): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { headers: { Accept: 'application/json' }, signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    return (await res.json()) as T;
  } catch (error) {
    if (attempt >= 3) throw error;
    await new Promise(r => setTimeout(r, 3000 * attempt));
    return fetchJson<T>(url, attempt + 1);
  } finally {
    clearTimeout(timer);
  }
}

export const LETTERS: Letter[] = ['A', 'B', 'C', 'D'];

/** True when `s` is a complete solved question, so a bad row can never break a page. */
export function isSample(s: unknown): s is Sample {
  const v = s as Sample;
  return !!v && typeof v === 'object' &&
    typeof v.question_text === 'string' && v.question_text.trim() !== '' &&
    LETTERS.includes(v.answer) &&
    typeof v.explanation === 'string' && v.explanation.trim() !== '' &&
    !!v.options && LETTERS.every(l => typeof v.options[l] === 'string' && v.options[l].trim() !== '');
}

export const slugify = (s: string) =>
  s.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

const KEEP_UPPER = new Set([
  'APPSC', 'TSPSC', 'UPSC', 'TSLPRB', 'APSLPRB', 'AP', 'SI', 'GS', 'AEE', 'EEE', 'ME', 'AO', 'CDPO', 'DAO',
  'FBO', 'FSO', 'FRO', 'EO', 'TPBO', 'CDS', 'CAPF', 'CISF', 'LDCE', 'EPFO', 'APFC', 'CSE', 'NTR', 'A.P',
  'I', 'II', 'III', 'IV', 'V', 'GS-1', 'AC(EXE)',
]);

function prettyWord(word: string): string {
  const upper = word.toUpperCase();
  if (!word) return word;
  if (KEEP_UPPER.has(upper)) return upper;
  if (/^[IVX]+$/i.test(word) && word.length <= 4) return upper; // roman numerals
  if (/\d/.test(word) && /^[A-Z0-9]+$/i.test(word) && word.length <= 4) return upper;
  if (['in', 'of', 'and', 'the'].includes(word.toLowerCase())) return word.toLowerCase();
  if (!/[a-z]/i.test(word)) return word;
  // Capitalise the first letter even after an opening bracket: "(technical" -> "(Technical".
  return word.toLowerCase().replace(/[a-z]/, c => c.toUpperCase());
}

export function prettyExamName(name: string): string {
  return name
    .trim()
    .replace(/\s+-\s*(\d)/g, ' $1') // "Paper - 3" / "Paper -2" -> "Paper 3" / "Paper 2"
    .replace(/\s+/g, ' ')
    .split(' ')
    .map(word => (KEEP_UPPER.has(word.toUpperCase()) ? word.toUpperCase() : word.split('-').map(prettyWord).join('-')))
    .join(' ');
}

export function renderExplanation(text: string): string {
  return text
    .split(/\n+/)
    .map(line => line.trim())
    .filter(Boolean)
    .map(line => {
      // Lines look like "📌 **Core Concept / Rule:** text". Drop the leading emoji.
      const cleaned = line.replace(/^[^\p{L}\p{N}*(]+/u, '');
      const html = esc(cleaned).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
      return `<p>${html}</p>`;
    })
    .join('');
}

/**
 * Sample questions work like a quiz: tap an option to see right or wrong and the
 * explanation. After the third question the reader is asked to practise the full
 * paper (the #practise-nudge template). Without JavaScript the options are plain
 * text and "Show answer" still works.
 */
export const SAMPLE_JS = `<script>
(function(){
  var done=0,nudged=false;
  function track(n,p){try{if(window.posthog&&posthog.capture)posthog.capture(n,p||{})}catch(e){}}
  function nudge(q){
    if(nudged)return;var t=document.getElementById('practise-nudge');if(!t||!t.content)return;
    nudged=true;q.parentNode.insertBefore(t.content.cloneNode(true),q.nextSibling);
    track('paper_nudge_shown',{after:done});
  }
  function count(q){if(q.getAttribute('data-done'))return;q.setAttribute('data-done','1');done++;if(done>=3)nudge(q);}
  var qs=document.querySelectorAll('.q[data-answer]');
  for(var i=0;i<qs.length;i++)(function(q){
    var ans=q.getAttribute('data-answer'),d=q.querySelector('details'),v=q.querySelector('.verdict');
    var opts=q.querySelectorAll('.opt');
    for(var j=0;j<opts.length;j++)(function(b){
      b.disabled=false;
      b.addEventListener('click',function(){
        if(q.getAttribute('data-picked'))return;
        var ok=b.getAttribute('data-l')===ans;q.setAttribute('data-picked',b.getAttribute('data-l'));
        b.className+=ok?' right':' wrong';b.setAttribute('aria-pressed','true');
        if(!ok){var r=q.querySelector('.opt[data-l="'+ans+'"]');if(r)r.className+=' right';}
        for(var k=0;k<opts.length;k++)opts[k].disabled=true;
        if(v){v.textContent=ok?'Correct!':'Not quite. The answer is '+ans+'.';v.className='verdict '+(ok?'ok':'no');}
        if(d)d.open=true;
        track('paper_sample_answered',{correct:ok});
        count(q);
      });
    })(opts[j]);
    if(d)d.addEventListener('toggle',function(){if(d.open)count(q);});
  })(qs[i]);
  document.addEventListener('click',function(e){
    var a=e.target&&e.target.closest?e.target.closest('[data-practise]'):null;
    if(a)track('paper_practise_clicked',{where:a.getAttribute('data-practise')});
  });
})();
</script>`;

export function renderSample(s: Sample, i: number, source?: string): string {
  // Buttons start disabled and are switched on by SAMPLE_JS, so they never look tappable without it.
  const opts = LETTERS.map(letter =>
    `<li><button type="button" class="opt" data-l="${letter}" disabled><b>${letter}</b><span>${esc(s.options[letter].trim())}</span></button></li>`).join('');
  const answerText = s.options[s.answer].trim();
  return `<article class="q" id="q${i + 1}" data-answer="${s.answer}">
<div class="q-head"><span class="no">Q${s.question_number ?? i + 1}</span><span>${esc(s.subject || 'General')}</span>${s.topic ? `<span>${esc(s.topic)}</span>` : ''}</div>
${source ? `<p class="q-src">${source}</p>` : ''}
<p class="q-text">${esc(s.question_text.trim())}</p>
<ul class="opts">${opts}</ul>
<p class="verdict" aria-live="polite"></p>
<details>
  <summary>Show answer and explanation</summary>
  <div class="ans">
    <p class="key">Answer: ${s.answer}. ${esc(answerText)}</p>
    ${s.unofficial ? '<span class="note">This answer comes from an unofficial answer key.</span>' : ''}
    ${renderExplanation(s.explanation)}
  </div>
</details>
</article>`;
}


export const HUB_CSS = `
.hub-link{margin:-8px 0 20px;font-weight:700}
.practise-box{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px 18px;background:var(--teal-soft);border:1.5px solid color-mix(in srgb,var(--teal) 40%,transparent);border-radius:18px;padding:16px 18px;margin:0 0 22px}
.practise-box > div{flex:1 1 260px;min-width:0}
.practise-box b{display:block;font-size:17px}
.practise-box p{margin:4px 0 0;font-size:14px;color:var(--ink-2)}
.practise-box .btn{flex:none}
@media (max-width:640px){.practise-box .btn{width:100%}}
.q + .practise-box{margin:0 0 14px}
.cta .cta-note{font-size:14px;margin:-6px 0 16px}
.cta .cta-note a{color:#fff}
.opts li{display:block;padding:0;border:0}
.opt{all:unset;box-sizing:border-box;display:flex;gap:10px;align-items:flex-start;width:100%;padding:9px 12px;border:1.5px solid var(--line);border-radius:12px;color:var(--ink);font:inherit}
.opt:not(:disabled){cursor:pointer}
.opt:not(:disabled):hover,.opt:focus-visible{border-color:var(--teal)}
.opt b{flex:none;display:grid;place-items:center;width:24px;height:24px;border-radius:8px;background:var(--page);font-size:12px}
.opt.right{border-color:#16a34a;background:color-mix(in srgb,#16a34a 12%,transparent)}
.opt.right b{background:#16a34a;color:#fff}
.opt.wrong{border-color:#dc2626;background:color-mix(in srgb,#dc2626 10%,transparent)}
.opt.wrong b{background:#dc2626;color:#fff}
.verdict{margin:-4px 0 10px;font-weight:800;min-height:0}
.verdict:empty{display:none}
.verdict.ok{color:#15803d}
.verdict.no{color:#b91c1c}
.free-tag{display:inline-block;margin-left:6px;padding:1px 8px;border-radius:99px;background:var(--teal-soft);color:var(--teal-deep);font-size:12px;font-weight:800}
.paper-table td.acts{text-align:right;white-space:nowrap}
.paper-table td.acts a{display:inline-block;margin-left:12px}
@media (max-width:640px){.paper-table td.acts a{display:block;margin:0 0 4px}}
.hub-link a{text-decoration:none}
.paper-table td a{font-weight:700;text-decoration:none}
.paper-table td.n{font-weight:600}
.q-src{margin:0 0 8px;font-size:13px;color:var(--ink-3)}
`;

