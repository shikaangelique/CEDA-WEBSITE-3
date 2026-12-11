import { getDocument, GlobalWorkerOptions, TextLayer } from './assets/pdfjs/pdf.mjs';

GlobalWorkerOptions.workerSrc = new URL('./assets/pdfjs/pdf.worker.mjs', import.meta.url).href;
const $ = s => document.querySelector(s);
const scroller = $('#pdf-scroll');
const container = $('#pdf-pages');
let pdf, observer, current = 10, pendingPage = 10, zoom = 1, width = 0, generation = 0;
let pages = [], dimensions = [], queue = new Set(), rendering = false, scrollTimer, resizeTimer;
const rendered = new Map();
let originalWidth = 595.3, originalHeight = 841.89;

function availableWidth() { const css = getComputedStyle(scroller); return scroller.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight); }
function setCurrent(n) { current = Math.min(pdf?.numPages || 87, Math.max(1,n)); $('#page-number').value = current; $('#previous-page').disabled = current === 1; $('#next-page').disabled = current === (pdf?.numPages || 87); }
function goToPage(n, label) {
  if (!Number.isFinite(n)) { $('#page-number').value = current; return; }
  n = Math.max(1,Math.min(pdf?.numPages || 87,Math.round(n)));
  pendingPage = n;
  setCurrent(n);
  $('#reading-location').textContent = label || `Reading the draft · PDF page ${n}`;
  if (!pdf || !scroller.clientWidth) return;
  if (Math.abs(availableWidth() * zoom - width) > 3) layout();
  const page = pages[n - 1];
  if (page) { scroller.scrollTop += page.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 20; queue.add(n); drain(); }
}
window.addEventListener('read-page', e => goToPage(e.detail.page, e.detail.label));
$('#page-number').addEventListener('change', e => goToPage(Number(e.target.value)));
$('#page-number').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); goToPage(Number(e.target.value)); } });
$('#previous-page').addEventListener('click', () => goToPage(current - 1));
$('#next-page').addEventListener('click', () => goToPage(current + 1));
function changeZoom(delta) { zoom = Math.max(.75,Math.min(1.75,Math.round((zoom + delta) * 100) / 100)); $('#zoom-level').textContent = zoom === 1 ? 'Fit width' : `${Math.round(zoom * 100)}%`; $('#zoom-out').disabled = zoom === .75; $('#zoom-in').disabled = zoom === 1.75; layout(); goToPage(current); }
$('#zoom-out').addEventListener('click', () => changeZoom(-.25));
$('#zoom-in').addEventListener('click', () => changeZoom(.25));

function layout() {
  if (!pdf || availableWidth() < 100) return;
  const desired = Math.floor(availableWidth() * zoom);
  if (Math.abs(desired - width) < 3 && pages.length) return;
  generation++; width = desired;
  queue.clear(); rendered.clear(); observer?.disconnect();
  container.replaceChildren();
  pages = Array.from({length:pdf.numPages}, (_,i) => {
    const div = document.createElement('div');
    div.className = 'pdf-page'; div.dataset.pageNumber = String(i+1); div.setAttribute('role','region'); div.setAttribute('aria-label',`Document page ${i+1}`);
    const size = dimensions[i] || {width:originalWidth,height:originalHeight};
    div.style.width = `${width}px`; div.style.height = `${width * size.height / size.width}px`;
    const placeholder = document.createElement('span'); placeholder.className = 'page-placeholder'; placeholder.textContent = `Page ${i+1}`; div.append(placeholder); container.append(div); return div;
  });
  observer = new IntersectionObserver(entries => { for (const entry of entries) { const n = Number(entry.target.dataset.pageNumber); if (entry.isIntersecting && !rendered.has(n)) queue.add(n); else if (!entry.isIntersecting) queue.delete(n); } drain(); }, { root:scroller, rootMargin:'700px 0px' });
  pages.forEach(p => observer.observe(p));
}
async function drain() {
  if (rendering || !pdf) return;
  rendering = true;
  try {
    while (queue.size) {
      const n = [...queue].sort((a,b) => Math.abs(a-current)-Math.abs(b-current))[0]; queue.delete(n);
      if (rendered.has(n)) continue;
      const thisGeneration = generation;
      const holder = pages[n-1]; if (!holder) continue;
      try {
        const page = await pdf.getPage(n);
        if (thisGeneration !== generation) continue;
        const base = page.getViewport({scale:1}); const scale = width/base.width;
        const viewport = page.getViewport({scale});
        holder.style.height = `${viewport.height}px`;
        const ratio = Math.min(devicePixelRatio || 1, 1.7);
        const canvas = document.createElement('canvas'); canvas.setAttribute('aria-hidden','true');
        canvas.width = Math.ceil(viewport.width * ratio); canvas.height = Math.ceil(viewport.height * ratio);
        await page.render({canvasContext:canvas.getContext('2d'),viewport,transform:ratio === 1 ? null : [ratio,0,0,ratio,0,0]}).promise;
        if (thisGeneration !== generation) { canvas.width = 0; continue; }
        holder.replaceChildren(canvas);
        const textDiv = document.createElement('div'); textDiv.className = 'textLayer'; textDiv.style.setProperty('--scale-factor', String(scale)); holder.append(textDiv);
        try { await new TextLayer({textContentSource:page.streamTextContent(),container:textDiv,viewport}).render(); } catch { /* Canvas and downloadable source remain available. */ }
        rendered.set(n,canvas);
      } catch {
        if (thisGeneration === generation) { holder.innerHTML = '<p class="page-placeholder">This page could not render. Use “Open PDF” above.</p>'; }
      }
    }
  } finally { rendering = false; }
}
scroller.addEventListener('scroll', () => {
  clearTimeout(scrollTimer);
  scrollTimer = setTimeout(() => {
    const top = scroller.getBoundingClientRect().top + 50;
    let nearest = current, distance = Infinity;
    pages.forEach((p,i) => { const rect = p.getBoundingClientRect(); if (rect.top <= top && rect.bottom > top) { nearest = i+1; distance = 0; } else if (distance > 0 && Math.abs(rect.top-top) < distance) { distance = Math.abs(rect.top-top); nearest = i+1; } });
    setCurrent(nearest);
    for (const [n,canvas] of rendered) {
      if (Math.abs(n-current) > 5) { canvas.width = 0; pages[n-1].replaceChildren(); rendered.delete(n); }
    }
  }, 100);
}, {passive:true});
function resize() { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { if (pdf && availableWidth() > 100 && Math.abs(availableWidth()*zoom-width) > 3) { const target = current; layout(); goToPage(target); } },150); }
new ResizeObserver(resize).observe(scroller);
window.addEventListener('reader-resize', resize);

try {
  const task = getDocument({url:new URL('./assets/youth-engagement-guidelines.pdf',import.meta.url).href,cMapUrl:new URL('./assets/pdfjs/cmaps/',import.meta.url).href,cMapPacked:true,standardFontDataUrl:new URL('./assets/pdfjs/standard_fonts/',import.meta.url).href,isEvalSupported:false});
  pdf = await task.promise;
  $('#page-count').textContent = pdf.numPages; $('#total-pages').textContent = pdf.numPages; $('#page-number').max = pdf.numPages;
  const first = await pdf.getPage(1); const box = first.getViewport({scale:1}); originalWidth = box.width; originalHeight = box.height;
  // Reserve each page's actual aspect ratio so landscape figures cannot shift a reading link.
  dimensions = await Promise.all(Array.from({length:pdf.numPages},async (_,i) => { const p = await pdf.getPage(i+1); const v = p.getViewport({scale:1}); return {width:v.width,height:v.height}; }));
  $('#pdf-loading').hidden = true;
  layout(); goToPage(pendingPage, $('#reading-location').textContent);
} catch {
  $('#pdf-loading').innerHTML = '<h3>The embedded reader could not load.</h3><p><a href="assets/youth-engagement-guidelines.pdf" target="_blank" rel="noopener">Open the PDF in a new tab</a>, or download it and return to the questionnaire.</p>';
}
