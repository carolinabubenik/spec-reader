const API = 'http://localhost:3010/api';

// State
let currentPath = '';
let allSpecs = [];
let activeFile = null;
let modalCurrentPath = '';
let modalSelectedPath = '';

// DOM refs
const pathInput = document.getElementById('path-input');
const btnLoad = document.getElementById('btn-load');
const btnBrowse = document.getElementById('btn-browse');
const recursiveToggle = document.getElementById('recursive-toggle');
const specList = document.getElementById('spec-list');
const sidebarTitle = document.getElementById('sidebar-title');
const specCount = document.getElementById('spec-count');
const searchInput = document.getElementById('search-input');
const welcomeScreen = document.getElementById('welcome-screen');
const fileViewer = document.getElementById('file-viewer');
const fileHeader = document.getElementById('file-header');
const fileContent = document.getElementById('file-content');
const modalOverlay = document.getElementById('modal-overlay');
const modalList = document.getElementById('modal-list');
const modalPathText = document.getElementById('modal-path');
const modalClose = document.getElementById('modal-close');
const modalUp = document.getElementById('modal-up');
const modalConfirm = document.getElementById('modal-confirm');
const modalSelected = document.getElementById('modal-selected');

// Load specs for a path
async function loadSpecs(dirPath) {
  if (!dirPath) return;
  currentPath = dirPath;
  pathInput.value = dirPath;

  specList.innerHTML = '<div class="loading"><div class="spinner"></div><span>Escaneando...</span></div>';
  sidebarTitle.textContent = dirPath.split(/[\\/]/).pop() || dirPath;
  specCount.textContent = '';

  try {
    const recursive = recursiveToggle.checked;
    const res = await fetch(`${API}/specs?path=${encodeURIComponent(dirPath)}&recursive=${recursive}`);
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

function getBadge(type) {
  const map = { markdown: 'badge-markdown', gherkin: 'badge-gherkin', test: 'badge-test', text: 'badge-text' };
  const label = { markdown: 'MD', gherkin: 'Feature', test: 'Spec', text: 'TXT' };
  return `<span class="badge ${map[type] || 'badge-text'}">${label[type] || type}</span>`;
}

function getIcon(type) {
  if (type === 'markdown') return `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#818cf8" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>`;
  if (type === 'gherkin') return `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#34d399" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>`;
  if (type === 'test') return `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fbbf24" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>`;
  return `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#9ca3af" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>`;
}

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)}MB`;
}

function renderSpecList(specs) {
  if (specs.length === 0) {
    specList.innerHTML = `<div class="empty-state"><svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg><p>No se encontraron specs<br/>en esta carpeta</p></div>`;
    return;
  }

  // Group by type
  const groups = {};
  specs.forEach(s => {
    if (!groups[s.type]) groups[s.type] = [];
    groups[s.type].push(s);
  });

  const typeOrder = ['markdown', 'gherkin', 'test', 'text', 'other'];
  const typeLabel = { markdown: 'Markdown', gherkin: 'Gherkin / Features', test: 'Specs & Tests', text: 'Texto', other: 'Otros' };

  let html = '';
  typeOrder.forEach(type => {
    if (!groups[type]) return;
    if (Object.keys(groups).length > 1) {
      html += `<div class="spec-group">${typeLabel[type]} (${groups[type].length})</div>`;
    }
    groups[type].forEach(spec => {
      html += `
        <div class="spec-item" data-path="${escHtml(spec.path)}" onclick="openFile('${escHtml(spec.path).replace(/'/g, "\\'")}')">
          <div class="spec-item-icon">${getIcon(spec.type)}</div>
          <div class="spec-item-body">
            <div class="spec-item-name">${escHtml(spec.name)}</div>
            <div class="spec-item-path">${escHtml(spec.relativePath)}</div>
            <div class="spec-item-meta">
              ${getBadge(spec.type)}
              <span class="spec-size">${formatSize(spec.size)}</span>
            </div>
          </div>
        </div>`;
    });
  });

  specList.innerHTML = html;
}

// Open and display a file
async function openFile(filePath) {
  activeFile = filePath;

  // Update active state in list
  document.querySelectorAll('.spec-item').forEach(el => {
    el.classList.toggle('active', el.dataset.path === filePath);
  });

  welcomeScreen.style.display = 'none';
  fileViewer.style.display = 'flex';
  fileContent.innerHTML = '<div class="loading"><div class="spinner"></div><span>Cargando...</span></div>';

  const spec = allSpecs.find(s => s.path === filePath);

  try {
    const res = await fetch(`${API}/file?path=${encodeURIComponent(filePath)}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);

    const name = filePath.split(/[\\/]/).pop();
    fileHeader.innerHTML = `
      <div>
        <span class="file-header-title">${escHtml(name)}</span>
        <span class="file-header-path">${escHtml(filePath)}</span>
      </div>
      <div class="file-header-meta">
        ${spec ? getBadge(spec.type) : ''}
        ${spec ? `<span class="spec-size">${formatSize(spec.size)}</span>` : ''}
      </div>`;

    if (data.type === 'markdown' && data.html) {
      fileContent.innerHTML = `<div class="markdown-body">${data.html}</div>`;
      fileContent.querySelectorAll('pre code').forEach(el => hljs.highlightElement(el));
    } else if (data.type === 'gherkin') {
      const highlighted = highlightGherkin(data.raw);
      fileContent.innerHTML = `<div class="raw-body">${highlighted}</div>`;
    } else {
      fileContent.innerHTML = `<pre class="raw-body"><code>${escHtml(data.raw)}</code></pre>`;
      fileContent.querySelectorAll('pre code').forEach(el => hljs.highlightElement(el));
    }
  } catch (err) {
    fileContent.innerHTML = `<div class="empty-state"><p>Error al cargar el archivo: ${err.message}</p></div>`;
  }
}

function highlightGherkin(text) {
  const lines = text.split('\n').map(line => {
    const escaped = escHtml(line);
    if (line.trim().startsWith('#')) return `<span class="gherkin-comment">${escaped}</span>`;
    const keywords = ['Feature:', 'Background:', 'Scenario:', 'Scenario Outline:', 'Examples:', 'Rule:'];
    const stepKeywords = ['Given ', 'When ', 'Then ', 'And ', 'But '];
    for (const kw of keywords) {
      if (line.trim().startsWith(kw)) return `<span class="gherkin-scenario">${escaped}</span>`;
    }
    for (const kw of stepKeywords) {
      if (line.trim().startsWith(kw)) {
        return escaped.replace(new RegExp(`^(\\s*)(${kw})`), (_, sp, k) => `${sp}<span class="gherkin-keyword">${k}</span>`);
      }
    }
    return escaped;
  });
  return lines.join('\n');
}

// Search
searchInput.addEventListener('input', () => {
  const q = searchInput.value.toLowerCase().trim();
  if (!q) { renderSpecList(allSpecs); return; }
  const filtered = allSpecs.filter(s => s.name.toLowerCase().includes(q) || s.relativePath.toLowerCase().includes(q));
  renderSpecList(filtered);
  if (activeFile) {
    setTimeout(() => {
      const el = document.querySelector(`.spec-item[data-path="${CSS.escape(activeFile)}"]`);
      if (el) el.classList.add('active');
    }, 0);
  }
});

// Load button
btnLoad.addEventListener('click', () => {
  const p = pathInput.value.trim();
  if (p) loadSpecs(p);
});
pathInput.addEventListener('keydown', e => { if (e.key === 'Enter') { const p = pathInput.value.trim(); if (p) loadSpecs(p); } });
recursiveToggle.addEventListener('change', () => { if (currentPath) loadSpecs(currentPath); });

// Modal Browser
async function browseDir(dirPath) {
  modalCurrentPath = dirPath;
  modalPathText.textContent = dirPath;
  modalList.innerHTML = '<div class="loading"><div class="spinner"></div></div>';

  try {
    const res = await fetch(`${API}/browse?path=${encodeURIComponent(dirPath)}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);

    let html = '';
    data.entries.filter(e => e.isDirectory).forEach(entry => {
      const isSelected = entry.path === modalSelectedPath;
      html += `
        <div class="modal-item${isSelected ? ' selected' : ''}" data-path="${escHtml(entry.path)}" onclick="selectModalItem('${escHtml(entry.path).replace(/'/g, "\\'")}')">
          <span class="modal-item-icon">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>
          </span>
          <span class="modal-item-name">${escHtml(entry.name)}</span>
        </div>`;
    });

    if (!html) html = '<div class="empty-state"><p>No hay subcarpetas</p></div>';
    modalList.innerHTML = html;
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

function openModal() {
  modalSelectedPath = '';
  modalSelected.textContent = '';
  modalConfirm.disabled = true;
  modalOverlay.classList.add('open');

  // Load roots first
  fetch(`${API}/roots`).then(r => r.json()).then(data => {
    if (data.roots.length === 1) {
      browseDir(data.roots[0].path);
    } else {
      // Show drives
      modalCurrentPath = '';
      modalPathText.textContent = 'Este equipo';
      let html = '';
      data.roots.forEach(r => {
        html += `
          <div class="modal-item" data-path="${escHtml(r.path)}" onclick="selectModalItem('${escHtml(r.path).replace(/'/g, "\\'")}')">
            <span class="modal-item-icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="2" width="20" height="8" rx="2"/><rect x="2" y="14" width="20" height="8" rx="2"/></svg></span>
            <span class="modal-item-name">${escHtml(r.name)}</span>
          </div>`;
      });
      modalList.innerHTML = html;
    }
  });
}

btnBrowse.addEventListener('click', openModal);
modalClose.addEventListener('click', () => modalOverlay.classList.remove('open'));
modalOverlay.addEventListener('click', e => { if (e.target === modalOverlay) modalOverlay.classList.remove('open'); });

modalUp.addEventListener('click', () => {
  if (!modalCurrentPath) return;
  const parts = modalCurrentPath.replace(/\\/g, '/').split('/').filter(Boolean);
  if (parts.length <= 1) {
    // Go to roots
    openModal();
    return;
  }
  parts.pop();
  const parent = (parts.length === 1 && process?.platform !== 'linux') ? parts[0] + ':/' : parts.join('/');
  browseDir(parent || '/');
});

modalConfirm.addEventListener('click', () => {
  if (modalSelectedPath) {
    modalOverlay.classList.remove('open');
    loadSpecs(modalSelectedPath);
  }
});

// Utils
function escHtml(str) {
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function showToast(msg, type = '') {
  const t = document.createElement('div');
  t.className = 'toast' + (type ? ` ${type}` : '');
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 3500);
}
