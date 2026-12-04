const API = 'http://localhost:3010/api';

// ── Persisted prefs keys ──
const LS_LAST_PATH    = 'specreader_last_path';
const LS_LAST_BROWSE  = 'specreader_last_browse';
const LS_THEME        = 'specreader_theme';
const LS_RECURSIVE    = 'specreader_recursive';
const LS_TOC_OPEN     = 'specreader_toc_open';

// ── State ──
let currentPath = '';
let allSpecs = [];
let activeFile = null;
let zoomLevel = 1.0;
let annotationsOpen = false;
let tocOpen = localStorage.getItem(LS_TOC_OPEN) !== '0';
let clearConfirmTimeout = null;
let annSaveTimeout = null;
let tocHeadings = [];
let tocScrollHandler = null;

// ── DOM refs ──
const pathInput       = document.getElementById('path-input');
const btnLoad         = document.getElementById('btn-load');
const btnBrowse       = document.getElementById('btn-browse');
const recursiveToggle = document.getElementById('recursive-toggle');
const specList        = document.getElementById('spec-list');
const sidebarTitle    = document.getElementById('sidebar-title');
const specCount       = document.getElementById('spec-count');
const searchInput     = document.getElementById('search-input');
const welcomeScreen   = document.getElementById('welcome-screen');
const fileViewer      = document.getElementById('file-viewer');
const viewerHeader    = document.getElementById('viewer-header');
const fileContent     = document.getElementById('file-content');
const annPanel        = document.getElementById('annotations-panel');
const annTextarea     = document.getElementById('ann-textarea');
const annSavedInd     = document.getElementById('ann-saved-indicator');
const annClose        = document.getElementById('ann-close');
const annCopy         = document.getElementById('ann-copy');
const annClear        = document.getElementById('ann-clear');
const modalOverlay    = document.getElementById('modal-overlay');
const modalList       = document.getElementById('modal-list');
const modalPathText   = document.getElementById('modal-path');
const modalClose      = document.getElementById('modal-close');
const modalUp         = document.getElementById('modal-up');
const modalConfirm    = document.getElementById('modal-confirm');
const modalSelected   = document.getElementById('modal-selected');
const themeToggle     = document.getElementById('theme-toggle');
const tocPanel        = document.getElementById('toc-panel');
const tocList         = document.getElementById('toc-list');
const tocClose        = document.getElementById('toc-close');

// ── Note storage ──
const noteKey  = path => `specreader_note_${path}`;
const getNote  = path => localStorage.getItem(noteKey(path)) || '';
const saveNote = (path, text) => {
  if (text.trim()) localStorage.setItem(noteKey(path), text);
  else localStorage.removeItem(noteKey(path));
};

// ── Load specs ──
async function loadSpecs(dirPath) {
  if (!dirPath) return;
  currentPath = dirPath;
  pathInput.value = dirPath;
  localStorage.setItem(LS_LAST_PATH, dirPath);
  localStorage.setItem(LS_LAST_BROWSE, dirPath);
  specList.innerHTML = '<div class="loading"><div class="spinner"></div><span>Escaneando...</span></div>';
  sidebarTitle.textContent = dirPath.split(/[\\/]/).pop() || dirPath;
  specCount.textContent = '';

  try {
    const res = await fetch(`${API}/specs?path=${encodeURIComponent(dirPath)}&recursive=${recursiveToggle.checked}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    allSpecs = data.specs;
    renderSpecList(allSpecs);
    specCount.textContent = allSpecs.length;
  } catch (err) {
    specList.innerHTML = `<div class="empty-state"><p>Error: ${err.message}</p></div>`;
    showToast(err.message, 'error');
  }
}

// ── Spec list rendering ──
function getBadge(type) {
  const map   = { markdown: 'badge-markdown', gherkin: 'badge-gherkin', test: 'badge-test', text: 'badge-text' };
  const label = { markdown: 'MD', gherkin: 'Feature', test: 'Spec', text: 'TXT' };
  return `<span class="badge ${map[type] || 'badge-text'}">${label[type] || type}</span>`;
}

function getIcon(type) {
  const colors = { markdown: '#818cf8', gherkin: '#34d399', test: '#fbbf24', text: '#9ca3af' };
  const c = colors[type] || '#9ca3af';
  return `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>`;
}

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)}KB`;
  return `${(bytes / 1048576).toFixed(1)}MB`;
}

function renderSpecList(specs) {
  if (!specs.length) {
    specList.innerHTML = `<div class="empty-state"><svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg><p>No se encontraron specs<br/>en esta carpeta</p></div>`;
    return;
  }

  const groups = {};
  specs.forEach(s => { (groups[s.type] = groups[s.type] || []).push(s); });
  const typeOrder = ['markdown', 'gherkin', 'test', 'text', 'other'];
  const typeLabel = { markdown: 'Markdown', gherkin: 'Gherkin / Features', test: 'Specs & Tests', text: 'Texto', other: 'Otros' };
  const multiGroup = Object.keys(groups).length > 1;

  let html = '';
  typeOrder.forEach(type => {
    if (!groups[type]) return;
    if (multiGroup) html += `<div class="spec-group">${typeLabel[type]} (${groups[type].length})</div>`;
    groups[type].forEach(spec => {
      const hasNote = !!getNote(spec.path);
      const dot = hasNote ? '<span class="note-dot-sidebar" title="Tiene notas"></span>' : '';
      html += `
        <div class="spec-item" data-path="${escHtml(spec.path)}" onclick="openFile('${escHtml(spec.path).replace(/'/g, "\\'")}')">
          <div class="spec-item-icon">${getIcon(spec.type)}</div>
          <div class="spec-item-body">
            <div class="spec-item-name">${escHtml(spec.name)}${dot}</div>
            <div class="spec-item-path">${escHtml(spec.relativePath)}</div>
            <div class="spec-item-meta">${getBadge(spec.type)}<span class="spec-size">${formatSize(spec.size)}</span></div>
          </div>
        </div>`;
    });
  });

  specList.innerHTML = html;
  if (activeFile) {
    const el = specList.querySelector(`[data-path="${CSS.escape(activeFile)}"]`);
    if (el) el.classList.add('active');
  }
}

// ── Open file ──
// keepScroll: recarga el mismo archivo desde disco sin perder la posición de lectura
async function openFile(filePath, { keepScroll = false } = {}) {
  const savedScroll = keepScroll ? fileContent.scrollTop : 0;
  activeFile = filePath;
  ttsReset();

  document.querySelectorAll('.spec-item').forEach(el => {
    el.classList.toggle('active', el.dataset.path === filePath);
  });
  const sidebarItem = specList.querySelector(`[data-path="${CSS.escape(filePath)}"]`);
  if (sidebarItem) sidebarItem.scrollIntoView({ block: 'nearest' });

  welcomeScreen.style.display = 'none';
  fileViewer.style.display = 'flex';
  // Al recargar se deja el contenido viejo a la vista hasta que llega el nuevo, para que no salte
  if (!keepScroll) fileContent.innerHTML = '<div class="loading"><div class="spinner"></div><span>Cargando...</span></div>';

  renderViewerHeader(filePath);
  applyZoom();

  if (annotationsOpen) loadAnnotationIntoPanel(filePath);

  const spec = allSpecs.find(s => s.path === filePath);

  try {
    const res = await fetch(`${API}/file?path=${encodeURIComponent(filePath)}`, { cache: 'no-store' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    if (activeFile !== filePath) return;   // el usuario abrió otro archivo mientras cargaba

    if (data.type === 'markdown' && data.html) {
      fileContent.innerHTML = `<div class="markdown-body">${data.html}</div>`;
      fileContent.querySelectorAll('pre code').forEach(el => hljs.highlightElement(el));
      makeCollapsible(fileContent.querySelector('.markdown-body'));
    } else if (data.type === 'gherkin') {
      fileContent.innerHTML = `<div class="raw-body">${highlightGherkin(data.raw)}</div>`;
    } else {
      fileContent.innerHTML = `<pre class="raw-body"><code>${escHtml(data.raw)}</code></pre>`;
      fileContent.querySelectorAll('pre code').forEach(el => hljs.highlightElement(el));
    }

    applyZoom();
    buildToc(data.type);
    fileContent.scrollTop = savedScroll;
  } catch (err) {
    fileContent.innerHTML = `<div class="empty-state"><p>Error al cargar el archivo:<br/>${err.message}</p></div>`;
  }
}

// ── Viewer header ──
function renderViewerHeader(filePath) {
  const idx     = allSpecs.findIndex(s => s.path === filePath);
  const spec    = allSpecs[idx];
  const name    = filePath.split(/[\\/]/).pop();
  const hasPrev = idx > 0;
  const hasNext = idx < allSpecs.length - 1;
  const hasNote = !!getNote(filePath);
  const pct     = Math.round(zoomLevel * 100);

  viewerHeader.innerHTML = `
    <div class="vh-nav">
      <button class="btn-icon" id="btn-prev" title="Anterior (←)" ${hasPrev ? '' : 'disabled'} onclick="navigate(-1)">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="15 18 9 12 15 6"/></svg>
      </button>
      <button class="btn-icon" id="btn-next" title="Siguiente (→)" ${hasNext ? '' : 'disabled'} onclick="navigate(1)">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"/></svg>
      </button>
      <span class="vh-counter">${idx + 1} / ${allSpecs.length}</span>
    </div>
    <div class="vh-info">
      <span class="vh-title">${escHtml(name)}</span>
      <button class="btn-icon" onclick="reloadActiveFile()" title="Recargar desde disco (R)">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>
      </button>
      ${spec ? getBadge(spec.type) : ''}
      ${spec ? `<span class="spec-size">${formatSize(spec.size)}</span>` : ''}
    </div>
    <div class="vh-actions">
      <button class="btn-toc ${tocOpen ? 'active' : ''}" onclick="toggleToc()" title="Mostrar/ocultar índice de secciones">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>
        Índice
      </button>
      ${TTS_SUPPORTED ? `<button class="btn-toc ${ttsBarOpen ? 'active' : ''}" onclick="toggleTtsBar()" title="Leer el documento en voz alta">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>
        Escuchar
      </button>` : ''}
      <div class="zoom-controls">
        <button class="btn-icon" onclick="adjustZoom(-0.1)" title="Reducir (−)">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="5" y1="12" x2="19" y2="12"/></svg>
        </button>
        <span class="zoom-value" id="zoom-value">${pct}%</span>
        <button class="btn-icon" onclick="adjustZoom(0.1)" title="Aumentar (+)">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
        </button>
        <button class="btn-icon" onclick="resetZoom()" title="Restaurar zoom" style="opacity:${zoomLevel === 1 ? 0.3 : 1}">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 .49-4.49"/></svg>
        </button>
      </div>
      <button class="btn-notes ${annotationsOpen ? 'active' : ''}" onclick="toggleAnnotations()" title="Mis notas sobre este archivo">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
          <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
        </svg>
        Notas
        ${hasNote ? '<span class="note-badge"></span>' : ''}
      </button>
    </div>`;
}

function reloadActiveFile() {
  if (activeFile) openFile(activeFile, { keepScroll: true });
}

// ── Navigation ──
function navigate(direction) {
  if (!allSpecs.length || !activeFile) return;
  const idx = allSpecs.findIndex(s => s.path === activeFile);
  const next = allSpecs[idx + direction];
  if (next) openFile(next.path);
}

// ── Zoom ──
function adjustZoom(delta) {
  zoomLevel = Math.max(0.6, Math.min(2.0, Math.round((zoomLevel + delta) * 10) / 10));
  applyZoom();
  const el = document.getElementById('zoom-value');
  if (el) el.textContent = Math.round(zoomLevel * 100) + '%';
  const resetBtn = viewerHeader.querySelector('button[title="Restaurar zoom"]');
  if (resetBtn) resetBtn.style.opacity = zoomLevel === 1 ? '0.3' : '1';
}

function resetZoom() {
  zoomLevel = 1.0;
  applyZoom();
  const el = document.getElementById('zoom-value');
  if (el) el.textContent = '100%';
  const resetBtn = viewerHeader.querySelector('button[title="Restaurar zoom"]');
  if (resetBtn) resetBtn.style.opacity = '0.3';
}

function applyZoom() {
  fileContent.style.zoom = zoomLevel;
}

// ── Collapsible sections ──
function makeCollapsible(container) {
  if (!container) return;
  const elements = [...container.children];

  elements.forEach(heading => {
    if (!/^H[23]$/.test(heading.tagName)) return;
    const level = parseInt(heading.tagName[1]);

    const sectionBody = document.createElement('div');
    sectionBody.className = 'section-body';

    let sibling = heading.nextElementSibling;
    while (sibling) {
      const match = /^H([1-6])$/.exec(sibling.tagName);
      if (match && parseInt(match[1]) <= level) break;
      const toMove = sibling;
      sibling = sibling.nextElementSibling;
      sectionBody.appendChild(toMove);
    }

    heading.insertAdjacentElement('afterend', sectionBody);

    const btn = document.createElement('button');
    btn.className = 'section-toggle';
    btn.title = 'Colapsar sección';
    btn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"/></svg>`;
    heading.prepend(btn);

    btn.addEventListener('click', e => {
      e.stopPropagation();
      const collapsed = sectionBody.classList.toggle('collapsed');
      btn.classList.toggle('is-collapsed', collapsed);
      btn.title = collapsed ? 'Expandir sección' : 'Colapsar sección';
    });
  });
}

// ── Annotations ──
function toggleAnnotations() {
  annotationsOpen = !annotationsOpen;
  annPanel.classList.toggle('open', annotationsOpen);
  if (annotationsOpen && activeFile) {
    loadAnnotationIntoPanel(activeFile);
    setTimeout(() => annTextarea.focus(), 260);
  }
  if (activeFile) renderViewerHeader(activeFile);
}

function loadAnnotationIntoPanel(filePath) {
  annTextarea.value = getNote(filePath);
  // Reset clear button state
  clearClearConfirm();
}

annTextarea.addEventListener('input', () => {
  if (!activeFile) return;
  clearTimeout(annSaveTimeout);
  annSaveTimeout = setTimeout(() => {
    saveNote(activeFile, annTextarea.value);
    // Flash saved indicator
    annSavedInd.classList.add('visible');
    setTimeout(() => annSavedInd.classList.remove('visible'), 1500);
    // Update sidebar dot and header badge
    refreshNoteDots();
    renderViewerHeader(activeFile);
  }, 400);
});

annClose.addEventListener('click', () => {
  annotationsOpen = false;
  annPanel.classList.remove('open');
  if (activeFile) renderViewerHeader(activeFile);
});

annCopy.addEventListener('click', () => {
  const text = annTextarea.value.trim();
  if (!text) { showToast('No hay notas para copiar', 'error'); return; }
  const header = activeFile ? `# Notas: ${activeFile.split(/[\\/]/).pop()}\n\n` : '';
  navigator.clipboard.writeText(header + text).then(() => {
    annCopy.textContent = '✓ Copiado!';
    setTimeout(() => {
      annCopy.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg> Copiar todo`;
    }, 1800);
    showToast('Notas copiadas al portapapeles', 'success');
  });
});

annClear.addEventListener('click', () => {
  if (annClear.classList.contains('confirming')) {
    // Second click: confirm clear
    annTextarea.value = '';
    if (activeFile) {
      saveNote(activeFile, '');
      renderViewerHeader(activeFile);
      refreshNoteDots();
    }
    clearClearConfirm();
    showToast('Notas eliminadas');
  } else {
    // First click: ask for confirm
    annClear.textContent = '¿Confirmás?';
    annClear.classList.add('confirming');
    clearConfirmTimeout = setTimeout(clearClearConfirm, 3000);
  }
});

function clearClearConfirm() {
  clearTimeout(clearConfirmTimeout);
  annClear.textContent = 'Limpiar';
  annClear.classList.remove('confirming');
}

function refreshNoteDots() {
  document.querySelectorAll('.spec-item').forEach(el => {
    const path = el.dataset.path;
    const nameEl = el.querySelector('.spec-item-name');
    if (!nameEl) return;
    const existing = nameEl.querySelector('.note-dot-sidebar');
    const hasNote = !!getNote(path);
    if (hasNote && !existing) {
      const dot = document.createElement('span');
      dot.className = 'note-dot-sidebar';
      dot.title = 'Tiene notas';
      nameEl.appendChild(dot);
    } else if (!hasNote && existing) {
      existing.remove();
    }
  });
}

// ── Gherkin highlight ──
function highlightGherkin(text) {
  return text.split('\n').map(line => {
    const esc = escHtml(line);
    if (line.trim().startsWith('#')) return `<span class="gherkin-comment">${esc}</span>`;
    const scenarioKws = ['Feature:', 'Background:', 'Scenario:', 'Scenario Outline:', 'Examples:', 'Rule:'];
    const stepKws = ['Given ', 'When ', 'Then ', 'And ', 'But '];
    for (const kw of scenarioKws) if (line.trim().startsWith(kw)) return `<span class="gherkin-scenario">${esc}</span>`;
    for (const kw of stepKws) {
      if (line.trim().startsWith(kw)) {
        return esc.replace(new RegExp(`^(\\s*)(${kw})`), (_, sp, k) => `${sp}<span class="gherkin-keyword">${k}</span>`);
      }
    }
    return esc;
  }).join('\n');
}

// ── Search ──
searchInput.addEventListener('input', () => {
  const q = searchInput.value.toLowerCase().trim();
  renderSpecList(q ? allSpecs.filter(s => s.name.toLowerCase().includes(q) || s.relativePath.toLowerCase().includes(q)) : allSpecs);
});

// ── Load button ──
btnLoad.addEventListener('click', () => { const p = pathInput.value.trim(); if (p) loadSpecs(p); });
pathInput.addEventListener('keydown', e => { if (e.key === 'Enter') { const p = pathInput.value.trim(); if (p) loadSpecs(p); } });
recursiveToggle.addEventListener('change', () => { if (currentPath) loadSpecs(currentPath); });

// ── Keyboard navigation ──
document.addEventListener('keydown', e => {
  const tag = document.activeElement?.tagName;
  if (e.key === 'Escape' && tts.playing) { ttsPause(); return; }
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  if (e.key === 'ArrowLeft')  navigate(-1);
  if (e.key === 'ArrowRight') navigate(1);
  if ((e.key === '+' || e.key === '=') && !e.ctrlKey) adjustZoom(0.1);
  if (e.key === '-' && !e.ctrlKey) adjustZoom(-0.1);
  if (e.key === '0' && !e.ctrlKey) resetZoom();
  if ((e.key === 'r' || e.key === 'R') && !e.ctrlKey && !e.metaKey && !e.altKey) reloadActiveFile();
});

// ── Modal Browser ──
let modalCurrentPath = '';
let modalSelectedPath = '';

async function browseDir(dirPath) {
  modalCurrentPath = dirPath;
  modalPathText.textContent = dirPath;
  localStorage.setItem(LS_LAST_BROWSE, dirPath);
  modalList.innerHTML = '<div class="loading"><div class="spinner"></div></div>';
  try {
    const res = await fetch(`${API}/browse?path=${encodeURIComponent(dirPath)}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    const dirs = data.entries.filter(e => e.isDirectory);
    if (!dirs.length) { modalList.innerHTML = '<div class="empty-state"><p>No hay subcarpetas</p></div>'; return; }
    modalList.innerHTML = dirs.map(entry => {
      const sel = entry.path === modalSelectedPath;
      return `<div class="modal-item${sel ? ' selected' : ''}" data-path="${escHtml(entry.path)}" onclick="selectModalItem('${escHtml(entry.path).replace(/'/g, "\\'")}')">
        <span class="modal-item-icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg></span>
        <span class="modal-item-name">${escHtml(entry.name)}</span>
      </div>`;
    }).join('');
  } catch (err) {
    modalList.innerHTML = `<div class="empty-state"><p>${err.message}</p></div>`;
  }
}

function selectModalItem(path) {
  modalSelectedPath = path;
  modalSelected.textContent = path;
  modalConfirm.disabled = false;
  document.querySelectorAll('.modal-item').forEach(el => el.classList.toggle('selected', el.dataset.path === path));
  browseDir(path);
}

async function openModal() {
  modalSelectedPath = '';
  modalSelected.textContent = '';
  modalConfirm.disabled = true;
  modalOverlay.classList.add('open');

  const lastBrowse = localStorage.getItem(LS_LAST_BROWSE);
  if (lastBrowse) {
    try {
      const res = await fetch(`${API}/browse?path=${encodeURIComponent(lastBrowse)}`);
      if (res.ok) { browseDir(lastBrowse); return; }
    } catch {}
  }

  fetch(`${API}/roots`).then(r => r.json()).then(data => {
    if (data.roots.length === 1) {
      browseDir(data.roots[0].path);
    } else {
      modalCurrentPath = '';
      modalPathText.textContent = 'Este equipo';
      modalList.innerHTML = data.roots.map(r =>
        `<div class="modal-item" data-path="${escHtml(r.path)}" onclick="selectModalItem('${escHtml(r.path).replace(/'/g, "\\'")}')">
          <span class="modal-item-icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="2" width="20" height="8" rx="2"/><rect x="2" y="14" width="20" height="8" rx="2"/></svg></span>
          <span class="modal-item-name">${escHtml(r.name)}</span>
        </div>`
      ).join('');
    }
  });
}

btnBrowse.addEventListener('click', openModal);
modalClose.addEventListener('click', () => modalOverlay.classList.remove('open'));
modalOverlay.addEventListener('click', e => { if (e.target === modalOverlay) modalOverlay.classList.remove('open'); });
modalUp.addEventListener('click', () => {
  if (!modalCurrentPath) return;
  const parts = modalCurrentPath.replace(/\\/g, '/').split('/').filter(Boolean);
  if (parts.length <= 1) { openModal(); return; }
  parts.pop();
  browseDir(parts.length === 1 ? parts[0] + ':/' : parts.join('/'));
});
modalConfirm.addEventListener('click', () => {
  if (modalSelectedPath) { modalOverlay.classList.remove('open'); loadSpecs(modalSelectedPath); }
});

// ── Utils ──
function escHtml(str) {
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function showToast(msg, type = '') {
  const t = document.createElement('div');
  t.className = 'toast' + (type ? ` ${type}` : '');
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 3000);
}

function slugify(str) {
  return String(str).toLowerCase().trim()
    .replace(/[^\w\s-]/g, '').replace(/[\s_-]+/g, '-').replace(/^-+|-+$/g, '') || 'sec';
}

// ── TOC ──
function buildToc(fileType) {
  tocHeadings = [];
  if (tocScrollHandler) {
    fileContent.removeEventListener('scroll', tocScrollHandler);
    tocScrollHandler = null;
  }

  if (fileType === 'markdown') {
    const body = fileContent.querySelector('.markdown-body');
    if (body) {
      const seen = {};
      body.querySelectorAll('h1, h2, h3, h4').forEach(h => {
        const text = (h.textContent || '').replace(/^\s*[▶▼]?\s*/, '').trim();
        if (!text) return;
        let id = slugify(text);
        if (seen[id]) { id = `${id}-${++seen[id]}`; } else { seen[id] = 1; }
        h.id = id;
        tocHeadings.push({ id, text, level: parseInt(h.tagName[1]), el: h });
      });
    }
  } else if (fileType === 'gherkin') {
    const body = fileContent.querySelector('.raw-body');
    if (body) {
      const lines = body.innerHTML.split('\n');
      const seen = {};
      const out = lines.map(line => {
        const plain = line.replace(/<[^>]+>/g, '');
        const m = plain.match(/^(\s*)(Feature:|Background:|Rule:|Scenario Outline:|Scenario:|Examples:)\s*(.*)$/);
        if (!m) return line;
        const kw = m[2], rest = m[3] || '';
        const label = `${kw} ${rest}`.trim();
        let id = slugify(label);
        if (seen[id]) { id = `${id}-${++seen[id]}`; } else { seen[id] = 1; }
        const level = kw.startsWith('Feature') ? 1 : (kw.startsWith('Background') || kw.startsWith('Rule') ? 2 : 3);
        tocHeadings.push({ id, text: label, level });
        return `<span class="gherkin-anchor" id="${id}"></span>${line}`;
      });
      body.innerHTML = out.join('\n');
    }
  }

  renderToc();
  applyTocVisibility();
}

function renderToc() {
  if (!tocHeadings.length) {
    tocList.innerHTML = '<div class="toc-empty">Sin secciones detectadas en este archivo</div>';
    return;
  }
  tocList.innerHTML = tocHeadings.map(h =>
    `<a class="toc-item level-${h.level}" data-id="${escHtml(h.id)}" onclick="scrollToHeading('${escHtml(h.id).replace(/'/g, "\\'")}'); return false;" title="${escHtml(h.text)}">${escHtml(h.text)}</a>`
  ).join('');

  tocScrollHandler = () => updateActiveTocItem();
  fileContent.addEventListener('scroll', tocScrollHandler, { passive: true });
  updateActiveTocItem();
}

function updateActiveTocItem() {
  if (!tocHeadings.length) return;
  const containerTop = fileContent.getBoundingClientRect().top;
  let activeId = tocHeadings[0].id;
  for (const h of tocHeadings) {
    const el = h.el || fileContent.querySelector(`#${CSS.escape(h.id)}`);
    if (!el) continue;
    const top = el.getBoundingClientRect().top - containerTop;
    if (top - 40 <= 0) activeId = h.id;
    else break;
  }
  tocList.querySelectorAll('.toc-item').forEach(el => {
    el.classList.toggle('active', el.dataset.id === activeId);
  });
}

function scrollToHeading(id) {
  const el = fileContent.querySelector(`#${CSS.escape(id)}`);
  if (!el) return;
  const sectionBody = el.parentElement && el.parentElement.classList.contains('section-body') ? null : el.nextElementSibling;
  if (sectionBody && sectionBody.classList && sectionBody.classList.contains('section-body') && sectionBody.classList.contains('collapsed')) {
    sectionBody.classList.remove('collapsed');
    const btn = el.querySelector('.section-toggle');
    if (btn) { btn.classList.remove('is-collapsed'); btn.title = 'Colapsar sección'; }
  }
  el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function toggleToc() {
  tocOpen = !tocOpen;
  localStorage.setItem(LS_TOC_OPEN, tocOpen ? '1' : '0');
  applyTocVisibility();
  if (activeFile) renderViewerHeader(activeFile);
}

function applyTocVisibility() {
  tocPanel.classList.toggle('open', tocOpen && tocHeadings.length > 0);
  tocPanel.classList.toggle('empty', !tocHeadings.length);
}

tocClose.addEventListener('click', () => {
  tocOpen = false;
  localStorage.setItem(LS_TOC_OPEN, '0');
  applyTocVisibility();
  if (activeFile) renderViewerHeader(activeFile);
});

// ── Theme ──
function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem(LS_THEME, theme);
  const dark = document.querySelector('link[href*="github-dark"]');
  if (dark) dark.disabled = theme === 'light';
  let light = document.querySelector('link[data-hljs-light]');
  if (theme === 'light') {
    if (!light) {
      light = document.createElement('link');
      light.rel = 'stylesheet';
      light.href = 'https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/styles/github.min.css';
      light.dataset.hljsLight = '1';
      document.head.appendChild(light);
    }
    light.disabled = false;
  } else if (light) {
    light.disabled = true;
  }
}

themeToggle.addEventListener('click', () => {
  const current = document.documentElement.getAttribute('data-theme') || 'dark';
  applyTheme(current === 'dark' ? 'light' : 'dark');
});

// ── Lectura en voz alta (Web Speech API) ──
// Lee el documento por unidades (párrafo, ítem de lista, título, fila de tabla).
// Cada unidad se parte en fragmentos cortos porque Chrome corta las locuciones
// largas a los ~15 s. Pausar = cancelar y recordar la posición: speechSynthesis.pause()
// no es confiable con las voces online de Edge/Chrome.
const TTS_SUPPORTED = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
const LS_TTS_VOICE  = 'specreader_tts_voice';
const LS_TTS_RATE   = 'specreader_tts_rate';
const TTS_BLOCKS    = 'h1,h2,h3,h4,h5,h6,p,li,blockquote,tr,dt,dd';
const TTS_MAX_CHUNK = 180;

const ttsBar      = document.getElementById('tts-bar');
const ttsPlayBtn  = document.getElementById('tts-play');
const ttsProgress = document.getElementById('tts-progress');
const ttsVoiceSel = document.getElementById('tts-voice');
const ttsRateSel  = document.getElementById('tts-rate');

let ttsBarOpen = false;
const tts = { units: null, idx: 0, chunk: 0, playing: false, token: 0, utter: null, currentEl: null };

function ttsCleanText(text) {
  return String(text)
    .replace(/\p{Extended_Pictographic}️?/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function ttsSplit(text) {
  const sentences = text.split(/(?<=[.!?;:])\s+/);
  const chunks = [];
  let cur = '';
  const push = s => { if (s.trim()) chunks.push(s.trim()); };
  for (let s of sentences) {
    // Oraciones muy largas: cortar por comas y, si no alcanza, por palabras
    while (s.length > TTS_MAX_CHUNK) {
      let cut = s.lastIndexOf(', ', TTS_MAX_CHUNK);
      if (cut < TTS_MAX_CHUNK / 3) cut = s.lastIndexOf(' ', TTS_MAX_CHUNK);
      if (cut <= 0) cut = TTS_MAX_CHUNK - 1;
      push(cur); cur = '';
      push(s.slice(0, cut + 1));
      s = s.slice(cut + 1);
    }
    if ((cur + ' ' + s).length > TTS_MAX_CHUNK) { push(cur); cur = s; }
    else cur = cur ? `${cur} ${s}` : s;
  }
  push(cur);
  return chunks;
}

function ttsBuildUnits() {
  const units = [];
  const md = fileContent.querySelector('.markdown-body');
  if (md) {
    md.querySelectorAll(TTS_BLOCKS).forEach(el => {
      if (el.closest('pre')) return;
      let text;
      if (el.tagName === 'TR') {
        text = [...el.cells].map(c => c.textContent.trim()).filter(Boolean).join(', ');
      } else {
        // Solo el texto propio: los bloques anidados (p dentro de li, listas anidadas) son unidades aparte
        const clone = el.cloneNode(true);
        clone.querySelectorAll(`${TTS_BLOCKS},pre,table,.section-toggle`).forEach(n => n.remove());
        text = clone.textContent;
      }
      text = ttsCleanText(text);
      if (text) units.push({ el, chunks: ttsSplit(text) });
    });
  } else {
    // Gherkin / texto plano: una unidad por línea, sin resaltado
    const raw = fileContent.querySelector('.raw-body');
    (raw ? raw.textContent : '').split('\n').forEach(line => {
      const text = ttsCleanText(line);
      if (text) units.push({ el: null, chunks: ttsSplit(text) });
    });
  }
  return units;
}

function ttsIsSkipped(unit) {
  return unit.el && unit.el.closest('.section-body.collapsed');
}

function ttsFirstVisibleIdx() {
  const top = fileContent.getBoundingClientRect().top;
  const i = tts.units.findIndex(u => u.el && !ttsIsSkipped(u) && u.el.getBoundingClientRect().bottom > top + 8);
  return i < 0 ? 0 : i;
}

function ttsHighlight(unit) {
  if (tts.currentEl) tts.currentEl.classList.remove('tts-current');
  tts.currentEl = unit ? unit.el : null;
  if (!tts.currentEl) return;
  tts.currentEl.classList.add('tts-current');
  const c = fileContent.getBoundingClientRect();
  const r = tts.currentEl.getBoundingClientRect();
  if (r.top < c.top + 20 || r.bottom > c.bottom - 20) {
    tts.currentEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
}

function ttsSelectedVoice() {
  return speechSynthesis.getVoices().find(v => v.name === ttsVoiceSel.value) || null;
}

// Voces "Multilingual" de Edge (p. ej. "Microsoft AndrewMultilingual Online (Natural)"): leen bien en español aunque su lang sea otro
function ttsIsMultilingual(v) {
  return /multilingual/i.test(v.name);
}

function ttsSpeakCurrent() {
  const token = ++tts.token;
  speechSynthesis.cancel();
  while (tts.idx < tts.units.length && ttsIsSkipped(tts.units[tts.idx])) { tts.idx++; tts.chunk = 0; }
  if (tts.idx >= tts.units.length) { ttsFinish(); return; }

  const unit = tts.units[tts.idx];
  ttsHighlight(unit);
  ttsUpdateUi();

  const u = new SpeechSynthesisUtterance(unit.chunks[tts.chunk]);
  const voice = ttsSelectedVoice();
  if (voice) { u.voice = voice; u.lang = voice.lang; } else { u.lang = 'es-AR'; }
  u.rate = parseFloat(ttsRateSel.value) || 1;
  u.onend = () => {
    if (token !== tts.token || !tts.playing) return;
    tts.chunk++;
    if (tts.chunk >= unit.chunks.length) { tts.idx++; tts.chunk = 0; }
    ttsSpeakCurrent();
  };
  u.onerror = e => {
    if (token !== tts.token || e.error === 'interrupted' || e.error === 'canceled') return;
    ttsPause();
    showToast(`No se pudo leer en voz alta (${e.error})`, 'error');
  };
  tts.utter = u; // referencia viva: evita que Chrome recolecte la locución y no dispare onend
  speechSynthesis.speak(u);
}

function ttsPlay() {
  if (!activeFile) return;
  if (!tts.units) {
    tts.units = ttsBuildUnits();
    if (!tts.units.length) { showToast('No hay texto para leer en este archivo', 'error'); tts.units = null; return; }
    tts.idx = ttsFirstVisibleIdx();
    tts.chunk = 0;
  }
  if (tts.idx >= tts.units.length) { tts.idx = 0; tts.chunk = 0; }
  tts.playing = true;
  ttsSpeakCurrent();
}

function ttsPause() {
  tts.playing = false;
  tts.token++;
  speechSynthesis.cancel();
  ttsUpdateUi();
}

function ttsStop() {
  ttsPause();
  if (tts.units) { tts.idx = 0; tts.chunk = 0; }
  ttsHighlight(null);
  ttsUpdateUi();
}

function ttsFinish() {
  tts.playing = false;
  ttsHighlight(null);
  ttsUpdateUi();
  ttsProgress.textContent = 'Fin del documento';
}

function ttsReset() {
  if (!TTS_SUPPORTED) return;
  ttsPause();
  ttsHighlight(null);
  tts.units = null;
  tts.idx = 0;
  tts.chunk = 0;
  ttsUpdateUi();
}

function ttsJump(delta) {
  if (!tts.units) { ttsPlay(); return; }
  let i = tts.idx + delta;
  while (i >= 0 && i < tts.units.length && ttsIsSkipped(tts.units[i])) i += delta;
  if (i < 0 || i >= tts.units.length) return;
  tts.idx = i;
  tts.chunk = 0;
  if (tts.playing) ttsSpeakCurrent();
  else { ttsHighlight(tts.units[i]); ttsUpdateUi(); }
}

function ttsUpdateUi() {
  ttsBar.classList.toggle('playing', tts.playing);
  ttsPlayBtn.title = tts.playing ? 'Pausar (Esc)' : 'Leer';
  ttsPlayBtn.setAttribute('aria-label', ttsPlayBtn.title);
  ttsProgress.textContent = tts.units ? `${Math.min(tts.idx + 1, tts.units.length)} / ${tts.units.length}` : '';
}

function toggleTtsBar() {
  ttsBarOpen = !ttsBarOpen;
  ttsBar.classList.toggle('open', ttsBarOpen);
  fileContent.classList.toggle('tts-active', ttsBarOpen);
  if (ttsBarOpen) ttsPlay();
  else ttsReset();
  if (activeFile) renderViewerHeader(activeFile);
}

function ttsLoadVoices() {
  const voices = speechSynthesis.getVoices();
  if (!voices.length) return;
  const norm = v => v.lang.replace('_', '-');
  const region = v => (norm(v).split('-')[1] || '').toUpperCase();
  const isEs = v => norm(v).toLowerCase().startsWith('es');
  const isSpain = v => isEs(v) && region(v) === 'ES';
  const isLatam = v => isEs(v) && !isSpain(v);   // es-AR, es-MX, es-US, es-419, …
  const isNatural = v => /natural|online/i.test(v.name);
  // Orden: rioplatense primero, después el resto de Latinoamérica; las voces "Natural" arriba en cada región
  const regionRank = v => ({ AR: 0, UY: 1 })[region(v)] ?? 2;
  const byRank = (a, b) => (isNatural(b) - isNatural(a)) || (regionRank(a) - regionRank(b)) || a.name.localeCompare(b.name);
  const multi  = voices.filter(ttsIsMultilingual).sort((a, b) => a.name.localeCompare(b.name));
  const rest   = voices.filter(v => !ttsIsMultilingual(v));
  const latam  = rest.filter(isLatam).sort(byRank);
  const spain  = rest.filter(isSpain).sort(byRank);
  const others = rest.filter(v => !isEs(v)).sort((a, b) => norm(a).localeCompare(norm(b)) || a.name.localeCompare(b.name));

  let regionNames = null;
  try { regionNames = new Intl.DisplayNames(['es'], { type: 'region' }); } catch {}
  const place = v => {
    const r = region(v);
    if (r === '419') return 'Latinoamérica';
    try { return (r && regionNames && regionNames.of(r)) || norm(v); } catch { return norm(v); }
  };
  const shortName = v => v.name
    .replace(/^(Microsoft|Google)\s+/, '')
    .replace(/\s+Online\s*\(Natural\)/i, '')
    .replace(/Multilingual/i, '')
    .replace(/\s*-\s*[^-]+\([^)]*\)\s*$/, '')   // "… - Spanish (Mexico)"
    .trim();
  const opt = v => `<option value="${escHtml(v.name)}">${escHtml(shortName(v))} · ${escHtml(place(v))}${isNatural(v) ? ' ✦' : ''}</option>`;
  const group = (label, list) => list.length ? `<optgroup label="${label}">${list.map(opt).join('')}</optgroup>` : '';
  ttsVoiceSel.innerHTML = group('Multilingües', multi) + group('Latinoamérica', latam) +group('España', spain) + group('Otros idiomas', others);

  const saved = localStorage.getItem(LS_TTS_VOICE);
  const pick = voices.find(v => v.name === saved) || multi[0] || latam[0] || spain[0] || voices.find(v => v.default) || voices[0];
  ttsVoiceSel.value = pick.name;
  ttsVoiceSel.title = (latam.length || multi.length) ?'Voz (✦ = voz natural)' :
    'Voz — no hay voces latinas instaladas. Probá en Edge, o agregá "Español (México)" en Configuración › Hora e idioma › Voz.';
}

// Muestra corta de la voz elegida, para poder compararlas sin arrancar la lectura
function ttsPreviewVoice() {
  ttsPause();
  const token = tts.token;
  const voice = ttsSelectedVoice();
  const isEs = voice && (voice.lang.toLowerCase().startsWith('es') || ttsIsMultilingual(voice));
  const u = new SpeechSynthesisUtterance(isEs || !voice ? 'Hola, así suena esta voz.' : 'Hello, this is how this voice sounds.');
  if (voice) { u.voice = voice; u.lang = voice.lang; }
  u.rate = parseFloat(ttsRateSel.value) || 1;
  u.onend = () => { if (token === tts.token) tts.utter = null; };
  tts.utter = u;
  speechSynthesis.speak(u);
}

if (TTS_SUPPORTED) {
  ttsLoadVoices();
  speechSynthesis.addEventListener('voiceschanged', ttsLoadVoices);

  const savedRate = localStorage.getItem(LS_TTS_RATE);
  if (savedRate && [...ttsRateSel.options].some(o => o.value === savedRate)) ttsRateSel.value = savedRate;

  ttsPlayBtn.addEventListener('click', () => (tts.playing ? ttsPause() : ttsPlay()));
  document.getElementById('tts-prev').addEventListener('click', () => ttsJump(-1));
  document.getElementById('tts-next').addEventListener('click', () => ttsJump(1));
  document.getElementById('tts-stop').addEventListener('click', ttsStop);
  document.getElementById('tts-close').addEventListener('click', () => { if (ttsBarOpen) toggleTtsBar(); });

  const restartIfPlaying = () => { if (tts.playing) ttsSpeakCurrent(); };
  ttsVoiceSel.addEventListener('change', () => {
    localStorage.setItem(LS_TTS_VOICE, ttsVoiceSel.value);
    if (tts.playing) restartIfPlaying(); else ttsPreviewVoice();
  });
  ttsRateSel.addEventListener('change', () => { localStorage.setItem(LS_TTS_RATE, ttsRateSel.value); restartIfPlaying(); });

  // Con el lector abierto, clic en un párrafo = leer desde ahí
  fileContent.addEventListener('click', e => {
    if (!ttsBarOpen || e.target.closest('a, button, input, textarea, select')) return;
    if (window.getSelection && String(window.getSelection()).trim()) return; // está seleccionando texto
    if (!tts.units) tts.units = ttsBuildUnits();
    for (let node = e.target; node && node !== fileContent; node = node.parentElement) {
      const i = tts.units.findIndex(u => u.el === node);
      if (i >= 0) { tts.idx = i; tts.chunk = 0; tts.playing = true; ttsSpeakCurrent(); return; }
    }
  });

  // Chrome sigue hablando después de recargar la página si no se cancela
  window.addEventListener('pagehide', () => speechSynthesis.cancel());
}

// ── Init: restore prefs ──
(function init() {
  applyTheme(localStorage.getItem(LS_THEME) || 'dark');

  if (localStorage.getItem(LS_RECURSIVE) === '1') recursiveToggle.checked = true;
  recursiveToggle.addEventListener('change', () => {
    localStorage.setItem(LS_RECURSIVE, recursiveToggle.checked ? '1' : '0');
  });

  const lastPath = localStorage.getItem(LS_LAST_PATH);
  if (lastPath) {
    pathInput.value = lastPath;
    loadSpecs(lastPath);
  }
})();
