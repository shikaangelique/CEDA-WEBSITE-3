import { groups, questions, SURVEY_VERSION } from './questions.js';
import { validGap, cleanGap, gapMarkup, updateGapUI } from './gap.js';

const $ = (s) => document.querySelector(s);
const escape = (s) => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const storageKey = `youth-guidelines:${SURVEY_VERSION}`;
let state = { id: crypto.randomUUID(), answers: {}, notes: {}, startedAt: new Date().toISOString(), receipt: null };
let storageAvailable = true;
try {
  const saved = JSON.parse(localStorage.getItem(storageKey));
  if (saved && typeof saved.answers === 'object' && typeof saved.notes === 'object' && typeof saved.id === 'string') {
    state = { ...state, ...saved };
    for (const q of questions) {
      const a = state.answers[q.id];
      if (q.type === 'single' && !q.options.includes(a)) delete state.answers[q.id];
      if (q.type === 'multi') state.answers[q.id] = Array.isArray(a) ? a.filter(v => q.options.includes(v)).slice(0, 3) : [];
      if (q.type === 'text' && typeof a !== 'string') delete state.answers[q.id];
      if (q.type === 'gap') state.answers[q.id] = a && typeof a === 'object' && !Array.isArray(a) ? cleanGap(a) : {};
    }
  }
} catch { storageAvailable = false; }
let collection = null; // { url, key } when Supabase is configured
async function rpc(name, body, timeout) {
  const response = await fetch(`${collection.url}/rest/v1/rpc/${name}`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: collection.key, Authorization: `Bearer ${collection.key}` }, body: JSON.stringify(body), cache: 'no-store', signal: AbortSignal.timeout(timeout) });
  const result = await response.json().catch(() => null);
  if (!response.ok) { const error = new Error(result?.message || 'Request failed.'); error.status = response.status; throw error; }
  return result;
}
let toastTimeout;
function toast(message) { $('#toast').textContent = message; $('#toast').hidden = false; clearTimeout(toastTimeout); toastTimeout = setTimeout(() => { $('#toast').hidden = true; }, 4200); }
function complete(q) { const a = state.answers[q.id]; return q.type === 'gap' ? validGap(a) : q.type === 'multi' ? Array.isArray(a) && a.length > 0 : typeof a === 'string' && !!a.trim(); }
function persist() {
  try { localStorage.setItem(storageKey, JSON.stringify(state)); storageAvailable = true; }
  catch { storageAvailable = false; }
  $('#save-status').textContent = storageAvailable ? 'Draft saved on this device' : 'Draft not saved · download a copy';
}
function refresh() {
  const count = questions.filter(complete).length;
  $('#progress').value = count;
  $('#progress-label').textContent = `${count} of ${questions.length} answered`;
  for (const q of questions) {
    const card = $(`#question-${q.id}`);
    card.querySelector('.answer-check').textContent = complete(q) ? '✓' : '';
    if (complete(q)) { card.classList.remove('invalid'); card.querySelector('.question-error').hidden = true; }
    if (q.type === 'multi') card.querySelector('.selection-count').textContent = `${(state.answers[q.id] || []).length} of 3 selected`;
    if (q.type === 'text') card.querySelector('.character-count').textContent = `${(state.answers[q.id] || '').length} / 2,000`;
  }
}
function markEdited() {
  if (state.receipt) { state.id = crypto.randomUUID(); state.receipt = null; }
}
function questionMarkup(q) {
  const refs = q.refs.map(r => `<button type="button" class="reference-button" data-page="${r.page}" data-label="${escape(r.label)}">${escape(r.label)}<span class="page-ref">p. ${r.page}</span></button>`).join('');
  const current = state.answers[q.id];
  const input = q.type === 'gap' ? gapMarkup(current, escape) : q.type === 'text'
    ? `<label class="sr-label" for="answer-${q.id}" hidden>Response to question ${q.id}</label><textarea id="answer-${q.id}" name="q${q.id}" maxlength="2000" rows="5" aria-labelledby="title-${q.id}" placeholder="${escape(q.placeholder)}">${escape(current || '')}</textarea><div class="text-meta"><button class="text-skip" type="button" data-skip="${q.id}">Unable to assess</button><span class="character-count">0 / 2,000</span></div>`
    : `<div class="choices ${q.compact || q.id === 1 ? 'compact-choices' : ''}">${q.options.map((option,i) => `<label class="choice"><input type="${q.type === 'multi' ? 'checkbox' : 'radio'}" name="q${q.id}" value="${escape(option)}" ${q.type === 'multi' ? (Array.isArray(current) && current.includes(option) ? 'checked' : '') : (current === option ? 'checked' : '')} /><span>${escape(option)}</span></label>`).join('')}</div>${q.type === 'multi' ? '<p class="selection-count" aria-live="polite"></p>' : ''}`;
  return `<article class="question-card" id="question-${q.id}" data-question="${q.id}"><div class="question-topline"><span class="question-number">QUESTION ${String(q.id).padStart(2,'0')} <span class="answer-check" aria-label="Answered"></span></span><span class="question-type">${q.type === 'gap' ? 'GUIDED RESPONSE' : q.type === 'multi' ? 'CHOOSE UP TO 3' : q.type === 'text' ? 'SHORT RESPONSE' : 'CHOOSE ONE'}</span></div><fieldset><legend id="title-${q.id}">${escape(q.title)}</legend><div class="reference-links">${refs}</div>${input}</fieldset>${q.note ? `<details class="note-toggle" ${state.notes[q.id] ? 'open' : ''}><summary>Add context <span>(optional)</span></summary><label class="note-label" for="note-${q.id}">Comment (optional)</label><textarea id="note-${q.id}" data-note="${q.id}" maxlength="2000" rows="3">${escape(state.notes[q.id] || '')}</textarea></details>` : ''}<p class="question-error" hidden>Please respond, or choose “Unable to assess” where available.</p></article>`;
}
$('#questions').innerHTML = groups.map(g => `<section class="question-group" id="group-${g.id}" data-section="${g.id}" aria-label="${escape(g.title)}">${questions.filter(q => q.group === g.id).map(questionMarkup).join('')}</section>`).join('');
refresh(); persist(); updateGapUI(state.answers[15]);

$('#survey-form').addEventListener('input', e => {
  const field = e.target;
  const card = field.closest('[data-question]');
  if (!card) return;
  const id = Number(card.dataset.question);
  const q = questions.find(q => q.id === id);
  markEdited();
  if (q.type === 'gap') {
    state.answers[id] = cleanGap({ ...(state.answers[id] || {}), [field.dataset.gap]: field.value });
    const a = state.answers[id];
    card.querySelectorAll('[data-gap]').forEach(el => { if (el.type === 'radio') el.checked = el.value === a[el.dataset.gap]; else el.value = a[el.dataset.gap] || ''; });
    updateGapUI(a);
  } else if (field.dataset.note) state.notes[id] = field.value;
  else if (q.type === 'multi') {
    let selected = [...card.querySelectorAll('input:checked')].map(el => el.value);
    if (field.checked && q.exclusive?.includes(field.value)) selected = [field.value];
    else if (field.checked) selected = selected.filter(v => !q.exclusive?.includes(v));
    if (selected.length > 3) { field.checked = false; toast('Choose up to three priorities. Deselect one to change your selection.'); return; }
    card.querySelectorAll('input').forEach(el => { el.checked = selected.includes(el.value); });
    state.answers[id] = selected;
  } else state.answers[id] = field.value;
  persist(); refresh();
});
$('#questions').addEventListener('click', e => {
  const skip = e.target.closest('[data-skip]');
  if (skip) {
    const field = $(`#answer-${skip.dataset.skip}`);
    if (field.value.trim() && field.value !== 'Unable to assess') { toast('Clear your written response first if you want to replace it with “Unable to assess”.'); return; }
    field.value = 'Unable to assess'; field.dispatchEvent(new Event('input', { bubbles: true }));
  }
});

function setView(documentView) {
  $('#workspace').classList.toggle('show-document', documentView);
  $('#survey-tab').setAttribute('aria-selected', String(!documentView));
  $('#document-tab').setAttribute('aria-selected', String(documentView));
  window.dispatchEvent(new Event('reader-resize'));
}
$('#survey-tab').addEventListener('click', () => setView(false));
$('#document-tab').addEventListener('click', () => setView(true));
$('.mobile-tabs').addEventListener('keydown', e => {
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); const show = e.key === 'ArrowRight'; setView(show); $(show ? '#document-tab' : '#survey-tab').focus(); }
});
document.addEventListener('click', e => {
  const ref = e.target.closest('[data-page]');
  if (!ref) return;
  if (matchMedia('(max-width:760px)').matches) { setView(true); $('#workspace').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  window.dispatchEvent(new CustomEvent('read-page', { detail: { page: Number(ref.dataset.page), label: ref.dataset.label } }));
});
$('#start-review').addEventListener('click', e => {
  e.preventDefault(); setView(false);
  $('#question-1').scrollIntoView({behavior:'smooth',block:'start'});
  $('#question-1 input').focus({preventScroll:true});
});
function payload() { return { id: state.id, surveyVersion: SURVEY_VERSION, document: 'Youth Engagement Guidelines - Final PDF.pdf — 87 pages', startedAt: state.startedAt, completedAt: new Date().toISOString(), complete: questions.every(complete), responses: questions.map(q => ({ questionId: q.id, question: q.title, type: q.type, references: q.refs, answer: state.answers[q.id] ?? null, context: state.notes[q.id] || '' })) }; }
function download() {
  const blob = new Blob([JSON.stringify(payload(), null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob); const a = document.createElement('a');
  a.href = url; a.download = `youth-guidelines-feedback-${state.id.slice(0,8)}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 2000);
  toast('Your response file has been prepared for download.');
}
$('#export-button').addEventListener('click', download);
$('#download-complete').addEventListener('click', download);
$('#edit-responses').addEventListener('click', () => { $('#completion').hidden = true; $('#survey-form').hidden = false; $('#question-1').scrollIntoView(); });
$('#reset-button').addEventListener('click', () => $('#reset-dialog').showModal());
$('#cancel-reset').addEventListener('click', () => $('#reset-dialog').close());
$('#confirm-reset').addEventListener('click', () => { try { localStorage.removeItem(storageKey); } catch {} location.reload(); });
$('#survey-form').addEventListener('submit', async e => {
  e.preventDefault();
  const missing = questions.filter(q => !complete(q));
  if (missing.length) {
    $('#form-message').textContent = `${missing.length} question${missing.length === 1 ? '' : 's'} still need a response. You can choose “Unable to assess” if needed.`;
    missing.forEach(q => { const card = $(`#question-${q.id}`); card.classList.add('invalid'); card.querySelector('.question-error').hidden = false; });
    const first = $(`#question-${missing[0].id}`); first.scrollIntoView({ behavior: 'smooth', block: 'start' }); first.querySelector('select,input,textarea').focus({ preventScroll: true }); return;
  }
  $('#form-message').textContent = '';
  $('#submit-button').disabled = true;
  $('#submit-button').textContent = collection ? 'Submitting feedback…' : 'Preparing responses…';
  try {
    if (collection) {
      const id = await rpc('submit_youth_guidelines_response', { payload: payload() }, 15000);
      state.receipt = id; persist(); refreshResponseCount();
      $('#completion-message').textContent = 'Your feedback has been submitted. You can keep a copy of your responses below.';
      $('#receipt').textContent = `Receipt: ${id}`;
    } else {
      download();
      $('#completion-message').textContent = 'Your responses are ready as a downloaded file. This static preview has no submission service, so your feedback has not been sent anywhere.';
      $('#receipt').textContent = '';
    }
    $('#survey-form').hidden = true; $('#completion').hidden = false; $('#completion').focus(); $('#completion').scrollIntoView({ behavior: 'smooth' });
  } catch (error) {
    $('#form-message').textContent = `${error?.status && error.status < 500 && error.message ? error.message + ' ' : 'Feedback could not be submitted. '}Your answers are still here. Try again, or download your responses to keep a copy.`;
    $('#form-message').focus();
  } finally { $('#submit-button').disabled = false; $('#submit-button').textContent = collection ? 'Submit feedback' : 'Finish & download responses'; }
});

try {
  const config = await import('./config.js');
  collection = config.supabaseUrl && config.supabaseAnonKey ? { url: config.supabaseUrl.replace(/\/$/, ''), key: config.supabaseAnonKey } : null;
} catch { collection = null; }
$('#submission-status').hidden = !!collection;
$('#submission-status').textContent = 'Online submission is unavailable right now. Finishing downloads a response file you can send to CEDA.';
$('#submit-button').textContent = collection ? 'Submit feedback' : 'Finish & download responses';
import('./reader.js').catch(() => { $('#pdf-loading').innerHTML = '<h3>The reader could not open.</h3><p><a href="assets/youth-engagement-guidelines.pdf" target="_blank" rel="noopener">Open the PDF in a new tab</a> or use Download draft above. Your questionnaire is still available.</p>'; });

async function refreshResponseCount() {
  try {
    if (!collection) throw new Error('Count unavailable');
    const count = await rpc('youth_guidelines_response_count', { p_version: SURVEY_VERSION }, 4000);
    if (!Number.isSafeInteger(count) || count < 0) throw new Error('Invalid count');
    $('#response-count').textContent = count.toLocaleString();
    $('#response-count-label').textContent = count === 1 ? 'response received' : 'responses received';
    $('#response-counter').classList.add('is-live');
    $('#response-counter').title = 'Completed responses to this version of the survey. Updated every 30 seconds.';
  } catch {
    $('#response-count').textContent = '—';
    $('#response-count-label').textContent = 'response count unavailable';
    $('#response-counter').classList.remove('is-live');
  }
}
refreshResponseCount();
setInterval(() => { if (!document.hidden) refreshResponseCount(); }, 30000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshResponseCount(); });
