// Guided response: political party membership, then (for members) which party
// decisions they take part in and how young members' views shape them.
export const memberOptions = ['Yes', 'No', 'Prefer not to say'];
export const decisionOptions = [
  'Electing branch, constituency or youth wing executives',
  'Selecting parliamentary or presidential candidates',
  'Shaping the manifesto or policy positions',
  'Planning campaigns and voter mobilisation',
  'None: I am not involved in party decisions',
];
export const decisionNone = 'None: I am not involved in party decisions';
export const voiceOptions = [
  'Directly: young members vote or hold decision-making positions',
  'Through youth wing leaders or youth organisers who represent us',
  'Informally: through personal access to party leaders',
  'Rarely: young members mobilise support, but their views are seldom sought',
];

export function cleanParty(answer = {}) {
  const member = memberOptions.includes(answer?.member) ? answer.member : '';
  if (member !== 'Yes') return { member };
  let decisions = Array.isArray(answer.decisions) ? [...new Set(answer.decisions.filter(d => decisionOptions.includes(d)))] : [];
  if (decisions.includes(decisionNone) && decisions.length > 1) decisions = [decisionNone];
  return { member, decisions, voice: voiceOptions.includes(answer.voice) ? answer.voice : '' };
}

export function validParty(answer) {
  if (!answer || typeof answer !== 'object' || Array.isArray(answer) || !memberOptions.includes(answer.member)) return false;
  if (answer.member !== 'Yes') return true;
  const d = answer.decisions;
  return Array.isArray(d) && d.length > 0 && d.every(v => decisionOptions.includes(v)) && (!d.includes(decisionNone) || d.length === 1) && voiceOptions.includes(answer.voice);
}

export function partyMarkup(answer = {}, escape) {
  const a = cleanParty(answer);
  const radio = (name, key, value, checked) => `<label class="choice"><input type="radio" name="${name}" data-party="${key}" value="${escape(value)}" ${checked ? 'checked' : ''} /><span>${escape(value)}</span></label>`;
  return `<div class="gap-cascade party-cascade">
    <div class="gap-step"><div class="choices compact-choices" role="radiogroup" aria-label="Registered party membership">${memberOptions.map(o => radio('party-member', 'member', o, a.member === o)).join('')}</div></div>
    <div class="gap-step" id="party-decisions-step" hidden><fieldset><legend>Which party decisions, if any, do you take part in?</legend><p class="party-help">Select all that apply.</p><div class="choices">${decisionOptions.map(o => `<label class="choice"><input type="checkbox" name="party-decisions" data-party="decisions" value="${escape(o)}" ${a.decisions?.includes(o) ? 'checked' : ''} /><span>${escape(o)}</span></label>`).join('')}</div></fieldset></div>
    <div class="gap-step" id="party-voice-step" hidden><fieldset><legend>How do young members’ views usually shape those decisions?</legend><div class="choices">${voiceOptions.map(o => radio('party-voice', 'voice', o, a.voice === o)).join('')}</div></fieldset></div>
  </div>`;
}

// Reads the current selections from the card, applying the "None" exclusivity
// relative to what was just clicked.
export function readParty(card, field) {
  const member = card.querySelector('[data-party=member]:checked')?.value || '';
  let decisions = [...card.querySelectorAll('[data-party=decisions]:checked')].map(el => el.value);
  if (field?.dataset.party === 'decisions' && field.checked) decisions = field.value === decisionNone ? [decisionNone] : decisions.filter(v => v !== decisionNone);
  const voice = card.querySelector('[data-party=voice]:checked')?.value || '';
  return cleanParty({ member, decisions, voice });
}

export function updatePartyUI(answer = {}) {
  const $ = s => document.querySelector(s);
  const member = answer.member === 'Yes';
  $('#party-decisions-step').hidden = !member;
  $('#party-voice-step').hidden = !member || !answer.decisions?.length;
  document.querySelectorAll('[data-party=decisions]').forEach(el => { el.checked = !!answer.decisions?.includes(el.value); });
  document.querySelectorAll('[data-party=voice]').forEach(el => { el.checked = el.value === answer.voice; });
}
