import { sections } from './sections.js';

export const sectors = [
  'Mining, including artisanal and small-scale mining',
  'Oil and gas',
  'Forestry and land',
  'Water resources',
  'Fisheries and coastal resources',
  'Climate change, carbon markets and the energy transition',
  'Biodiversity and protected areas',
  'Cross-sector / applies across the guidelines',
  'Other',
  'No gap identified',
];
const text = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
export function validGap(answer) {
  if (!answer || typeof answer !== 'object' || Array.isArray(answer) || !sectors.includes(answer.sector)) return false;
  if (answer.sector === 'No gap identified') return true;
  if (answer.sector === 'Other' && !text(answer.otherSector, 200)) return false;
  if (!['yes', 'no'].includes(answer.fits)) return false;
  if (answer.fits === 'yes' && !sections.some(s => s.id === answer.sectionId)) return false;
  if (answer.fits === 'no' && !text(answer.missingSection, 2000)) return false;
  return text(answer.description, 4000);
}
export function cleanGap(answer = {}) {
  if (answer.sector === 'No gap identified') return { sector: answer.sector };
  return {
    sector: answer.sector || '',
    otherSector: answer.sector === 'Other' ? answer.otherSector || '' : '',
    fits: answer.fits || '',
    sectionId: answer.fits === 'yes' ? answer.sectionId || '' : '',
    missingSection: answer.fits === 'no' ? answer.missingSection || '' : '',
    description: answer.description || '',
  };
}
export function gapMarkup(answer = {}, escape) {
  const a = cleanGap(answer);
  const options = sections.filter(s => s.id === s.chapter).map(chapter => `<optgroup label="${escape(`${chapter.id} · ${chapter.label}`)}">${sections.filter(s => s.chapter === chapter.id).map(s => `<option value="${s.id}" ${a.sectionId === s.id ? 'selected' : ''}>${escape(`${s.id.startsWith('annex') ? '' : s.id + ' · '}${s.label}${s.id === s.chapter ? ' (whole chapter)' : ''}`)}</option>`).join('')}</optgroup>`).join('');
  return `<div class="gap-cascade">
    <div class="gap-step"><label for="gap-sector">Which sector does the gap relate to?</label><select id="gap-sector" data-gap="sector"><option value="">Choose a sector</option>${sectors.map(s => `<option ${a.sector === s ? 'selected' : ''}>${escape(s)}</option>`).join('')}</select>
      <div id="gap-other-row" hidden><label for="gap-other">Other sector</label><input id="gap-other" data-gap="otherSector" type="text" maxlength="200" value="${escape(a.otherSector || '')}" /></div>
    </div>
    <div class="gap-step" id="gap-fit-step" hidden><fieldset><legend>Does this gap fit within an existing section of the report?</legend><div class="choices compact-choices"><label class="choice"><input type="radio" name="gap-fit" data-gap="fits" value="yes" ${a.fits === 'yes' ? 'checked' : ''} /><span>Yes</span></label><label class="choice"><input type="radio" name="gap-fit" data-gap="fits" value="no" ${a.fits === 'no' ? 'checked' : ''} /><span>No</span></label></div></fieldset>
      <div id="gap-section-row" hidden><label for="gap-section">Which section or subsection?</label><select id="gap-section" data-gap="sectionId"><option value="">Choose a section or subsection</option>${options}</select><button type="button" class="reference-button gap-reading-link" id="gap-read-section" hidden>Read this section</button></div>
      <div id="gap-missing-row" hidden><label for="gap-missing">Are any key sections missing from the report? Name them here.</label><textarea id="gap-missing" data-gap="missingSection" rows="3" maxlength="2000">${escape(a.missingSection || '')}</textarea></div>
    </div>
    <div class="gap-step" id="gap-description-step" hidden><label for="gap-description">Describe the gap you want filled. What is missing or not fully covered?</label><textarea id="gap-description" data-gap="description" rows="6" maxlength="4000">${escape(a.description || '')}</textarea><span id="gap-character-count" class="gap-character-count"></span></div>
  </div>`;
}
export function updateGapUI(answer = {}) {
  const $ = s => document.querySelector(s);
  const active = !!answer.sector && answer.sector !== 'No gap identified';
  const sectorReady = active && (answer.sector !== 'Other' || !!answer.otherSector?.trim());
  $('#gap-other-row').hidden = answer.sector !== 'Other';
  $('#gap-fit-step').hidden = !sectorReady;
  $('#gap-section-row').hidden = !sectorReady || answer.fits !== 'yes';
  $('#gap-missing-row').hidden = !sectorReady || answer.fits !== 'no';
  const section = sections.find(s => s.id === answer.sectionId);
  $('#gap-description-step').hidden = !sectorReady || !(answer.fits === 'yes' ? section : answer.fits === 'no' && answer.missingSection?.trim());
  const read = $('#gap-read-section'); read.hidden = !section;
  if (section) { read.dataset.page = section.page; read.dataset.label = `${section.id} · ${section.label}`; read.textContent = `Read this section · p. ${section.page}`; }
  $('#gap-character-count').textContent = `${(answer.description || '').length} / 4,000`;
}
