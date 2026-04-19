const express = require('express');
const fs = require('fs');
const path = require('path');
const { marked } = require('marked');
const cors = require('cors');

const app = express();
const PORT = 3010;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const SPEC_EXTENSIONS = ['.md', '.txt', '.feature', '.spec.md', '.spec.txt'];
const SPEC_PATTERNS = [/\.spec\.(js|ts|jsx|tsx)$/, /\.test\.(js|ts|jsx|tsx)$/, /\.feature$/];

function isSpecFile(filename) {
  const lower = filename.toLowerCase();
  if (SPEC_EXTENSIONS.some(ext => lower.endsWith(ext))) return true;
  if (SPEC_PATTERNS.some(p => p.test(lower))) return true;
  return false;
}

function getFileType(filename) {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.md')) return 'markdown';
  if (lower.endsWith('.feature')) return 'gherkin';
  if (lower.match(/\.(spec|test)\.(js|ts|jsx|tsx)$/)) return 'test';
  if (lower.endsWith('.txt')) return 'text';
  return 'other';
}

// Listar contenido de un directorio
app.get('/api/browse', (req, res) => {
  const dirPath = req.query.path || '/';
  try {
    const entries = fs.readdirSync(dirPath, { withFileTypes: true });
    const result = entries
      .filter(e => !e.name.startsWith('.'))
      .map(e => ({
        name: e.name,
        isDirectory: e.isDirectory(),
        path: path.join(dirPath, e.name).replace(/\\/g, '/'),
      }))
      .sort((a, b) => {
        if (a.isDirectory && !b.isDirectory) return -1;
        if (!a.isDirectory && b.isDirectory) return 1;
        return a.name.localeCompare(b.name);
      });
    res.json({ path: dirPath, entries: result });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Escanear specs en un directorio (con opción recursiva)
app.get('/api/specs', (req, res) => {
  const dirPath = req.query.path;
  const recursive = req.query.recursive === 'true';

  if (!dirPath) return res.status(400).json({ error: 'path requerido' });

  try {
    const specs = [];

    function scan(dir, depth = 0) {
      if (depth > 10) return;
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.name.startsWith('.')) continue;
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (recursive && !['node_modules', 'dist', 'build', '.git'].includes(entry.name)) {
            scan(fullPath, depth + 1);
          }
        } else if (isSpecFile(entry.name)) {
          const stat = fs.statSync(fullPath);
          specs.push({
            name: entry.name,
            path: fullPath.replace(/\\/g, '/'),
            relativePath: path.relative(dirPath, fullPath).replace(/\\/g, '/'),
            type: getFileType(entry.name),
            size: stat.size,
            modified: stat.mtime,
          });
        }
      }
    }

    scan(dirPath);
    res.json({ path: dirPath, specs });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Leer un archivo y convertir si es markdown
app.get('/api/file', (req, res) => {
  const filePath = req.query.path;
  if (!filePath) return res.status(400).json({ error: 'path requerido' });

  try {
    const raw = fs.readFileSync(filePath, 'utf-8');
    const type = getFileType(filePath);
    let html = null;

    if (type === 'markdown') {
      html = marked(raw);
    }

    res.json({ raw, html, type, path: filePath });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Raíces del sistema de archivos disponibles
app.get('/api/roots', (req, res) => {
  const roots = [];
  if (process.platform === 'win32') {
    for (let i = 65; i <= 90; i++) {
      const drive = String.fromCharCode(i) + ':/';
      try { fs.readdirSync(drive); roots.push({ name: drive, path: drive, isDirectory: true }); } catch {}
    }
  } else {
    roots.push({ name: '/', path: '/', isDirectory: true });
  }
  res.json({ roots });
});

app.listen(PORT, () => {
  console.log(`Spec Reader corriendo en http://localhost:${PORT}`);
});
