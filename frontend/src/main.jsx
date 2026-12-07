import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import * as pdfjsLib from 'pdfjs-dist';
import JSZip from 'jszip';
import { ArrowDownToLine, ArrowLeft, ArrowRight, Check, ChevronDown, CircleHelp, Clock3, FileText, Files, GripVertical, Layers2, LockKeyhole, Menu, Plus, RotateCw, Scissors, Sparkles, Trash2, Upload, X, Stamp, Hash } from 'lucide-react';
import './styles.css';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

const tools = [
  { id: 'merge', name: 'Merge PDFs', description: 'Bring files together in one document.', icon: Files, color: 'lavender', multi: true },
  { id: 'split', name: 'Split PDF', description: 'Separate every page into its own PDF.', icon: Scissors, color: 'peach' },
  { id: 'extract', name: 'Extract pages', description: 'Save just the pages you need.', icon: FileText, color: 'mint' },
  { id: 'delete', name: 'Delete pages', description: 'Remove pages from a document.', icon: Trash2, color: 'pink' },
  { id: 'organize', name: 'Reorder pages', description: 'Set a new page order for your PDF.', icon: Layers2, color: 'blue' },
  { id: 'rotate', name: 'Rotate PDF', description: 'Turn every page a quarter turn.', icon: RotateCw, color: 'yellow' },
  { id: 'watermark', name: 'Add watermark', description: 'Add a subtle label to every page.', icon: Stamp, color: 'blue' },
  { id: 'number', name: 'Page numbers', description: 'Number pages in your document.', icon: Hash, color: 'mint' }
];

function App() {
  const [active, setActive] = useState('merge');
  const [files, setFiles] = useState([]);
  const [range, setRange] = useState('');
  const [rotation, setRotation] = useState(90);
  const [watermarkSize, setWatermarkSize] = useState(32);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState('');
  const [history, setHistory] = useState([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [label, setLabel] = useState('');
  const [resultPreview, setResultPreview] = useState(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const input = useRef(null);
  const selectedTool = tools.find(tool => tool.id === active);
  const totalSize = useMemo(() => formatSize(files.reduce((sum, file) => sum + file.size, 0)), [files]);

  useEffect(() => { fetch(`${API_BASE}/api/history`).then(r => r.json()).then(setHistory).catch(() => {}); }, []);
  useEffect(() => () => { if (resultPreview?.url) URL.revokeObjectURL(resultPreview.url); }, [resultPreview]);
  function selectTool(id) { setActive(id); setError(''); setResultPreview(null); setMobileNavOpen(false); if (id !== active) { setRange(''); setLabel(''); } }
  function addFiles(list) {
    setError('');
    setResultPreview(null);
    const accepted = [...list].filter(file => file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf'));
    if (accepted.length !== list.length) setError('One or more files weren’t PDFs and were skipped.');
    setFiles(current => active === 'merge' ? [...current, ...accepted].slice(0, 30) : [...accepted].slice(0, 1));
  }
  function move(index, direction) {
    setResultPreview(null);
    setFiles(current => { const next = [...current]; const target = index + direction; if (target < 0 || target >= next.length) return next; [next[index], next[target]] = [next[target], next[index]]; return next; });
  }
  function exportResult() {
    if (!resultPreview) return;
    const link = document.createElement('a');
    link.href = resultPreview.url;
    link.download = resultPreview.name;
    link.click();
  }
  async function processFiles() {
    if (!files.length) return;
    setBusy(true); setError(''); setResultPreview(null);
    try {
      const data = new FormData(); files.forEach(file => data.append('files', file));
      data.append('operation', active); data.append('pageRanges', range); data.append('rotation', String(rotation)); data.append('label', label); data.append('watermarkSize', String(watermarkSize));
      const response = await fetch(`${API_BASE}/api/pdf`, { method: 'POST', body: data });
      if (!response.ok) { const body = await response.json(); throw new Error(body.error || 'Something went wrong. Please try again.'); }
      const blob = await response.blob();
      const name = response.headers.get('Content-Disposition')?.match(/filename="?([^";]+)"?/i)?.[1] || `${active}-pdf.${active === 'split' ? 'zip' : 'pdf'}`;
      let previewFile = blob;
      let previewLabel = 'PDF · first page';
      if (response.headers.get('Content-Type')?.includes('application/zip')) {
        const archive = await JSZip.loadAsync(blob);
        const firstPdf = Object.values(archive.files).filter(file => !file.dir && file.name.toLowerCase().endsWith('.pdf')).sort((a, b) => a.name.localeCompare(b.name))[0];
        if (!firstPdf) throw new Error('The split archive did not contain any PDF pages.');
        previewFile = await firstPdf.async('blob');
        previewLabel = 'Split archive · first page';
      }
      setResultPreview({ blob, previewFile, previewLabel, url: URL.createObjectURL(blob), name });
      setRange(''); fetch(`${API_BASE}/api/history`).then(r => r.json()).then(setHistory).catch(() => {});
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  const needsRange = ['extract', 'delete', 'organize'].includes(active);

  return <div className="app-shell">
    {mobileNavOpen && <button className="mobile-nav-backdrop" aria-label="Close menu" onClick={() => setMobileNavOpen(false)} />}
    <aside className={`sidebar ${mobileNavOpen ? 'sidebar-mobile-open' : ''}`}>
      <a className="brand" href="#home" onClick={e => { e.preventDefault(); selectTool('merge'); }}><span className="brand-icon"><Layers2 size={20} strokeWidth={2.2}/></span><span>paperflow<span className="brand-dot">.</span></span></a>
      <div className="side-label">WORKSPACE</div>
      <button className="nav-item nav-active"><span className="nav-symbol"><Files size={17}/></span> PDF tools</button>
      <button className="nav-item" onClick={() => { setHistoryOpen(!historyOpen); setMobileNavOpen(false); }}><Clock3 size={17}/> Recent files <span className="nav-count">{history.length || 0}</span></button>
      <div className="side-label tools-label">YOUR TOOLS <button className="tiny-plus" onClick={() => input.current?.click()} title="Add PDFs"><Plus size={14}/></button></div>
      <nav className="tool-nav">{tools.map(item => <button key={item.id} onClick={() => selectTool(item.id)} className={`nav-item ${active === item.id ? 'nav-selected' : ''}`}><span className={`mini-icon ${item.color}`}><item.icon size={14}/></span>{item.name}</button>)}</nav>
      <div className="sidebar-bottom"><div className="privacy-card"><span className="privacy-icon"><LockKeyhole size={15}/></span><div><strong>Your files stay yours.</strong><p>Files are processed securely and never stored.</p></div></div><button className="help-link"><CircleHelp size={16}/> Help center <ArrowRight size={14}/></button><div className="user-card"><div className="avatar">A</div><div><strong>Alex Morgan</strong><span>Free plan</span></div><ChevronDown className="user-chevron" size={15}/></div></div>
    </aside>

    <main className="main-content">
      <header className="topbar"><button className="mobile-menu" aria-label={mobileNavOpen ? 'Close menu' : 'Open menu'} aria-expanded={mobileNavOpen} onClick={() => setMobileNavOpen(open => !open)}><Menu size={20}/></button><div className="breadcrumbs"><span>Workspace</span><span className="crumb-slash">/</span><strong>PDF tools</strong></div><div className="top-actions"><span className="secure-indicator"><LockKeyhole size={13}/> Secure workspace</span><button className="upgrade-button">Upgrade plan <Sparkles size={14}/></button></div></header>
      <div className="page-content"><div className="page-heading"><div><div className="eyebrow"><span className="eyebrow-line"/> YOUR DOCUMENTS, IN GOOD HANDS</div><h1>A little less PDF fuss.</h1><p className="subtitle">Everything you need to work with your documents, all in one place.</p></div><button className="my-files-button" onClick={() => setHistoryOpen(!historyOpen)}><Clock3 size={15}/> My files <span className="button-count">{history.length}</span></button></div>
        <section className="workspace-card">
          <div className="workspace-top"><div className="selected-tool-icon"><selectedTool.icon size={20}/></div><div className="selected-tool-copy"><h2>{selectedTool.name}</h2><p>{selectedTool.description}</p></div><span className="step-label"><span>01</span> <i/> <span>02</span></span></div>
          <div className={`dropzone ${dragging ? 'dropzone-active' : ''} ${files.length ? 'dropzone-filled' : ''}`} onDragOver={e => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={e => { e.preventDefault(); setDragging(false); addFiles(e.dataTransfer.files); }} onClick={() => input.current?.click()}>
            <input ref={input} type="file" accept="application/pdf,.pdf" multiple={active === 'merge'} hidden onChange={e => { addFiles(e.target.files); e.target.value = ''; }}/>
            <div className="upload-mark"><Upload size={20}/></div><div className="drop-title">Drop your PDFs here <span>or <b>browse files</b></span></div><p className="drop-meta">PDF files only <i>·</i> Up to 40 MB each</p>
          </div>
          {files.length > 0 && <div className="file-list">{files.map((file, index) => <div className="file-row" key={`${file.name}-${index}`}><div className="pdf-chip">PDF</div><div className="file-info"><strong>{file.name}</strong><span>{formatSize(file.size)}</span></div>{active === 'merge' && files.length > 1 && <div className="order-buttons"><button onClick={e => { e.stopPropagation(); move(index, -1); }} aria-label="Move up" disabled={index === 0}><ArrowLeft size={14}/></button><GripVertical size={14}/><button onClick={e => { e.stopPropagation(); move(index, 1); }} aria-label="Move down" disabled={index === files.length - 1}><ArrowRight size={14}/></button></div>}<button className="remove-file" onClick={e => { e.stopPropagation(); setResultPreview(null); setFiles(current => current.filter((_, i) => i !== index)); }} aria-label={`Remove ${file.name}`}><X size={15}/></button></div>)}</div>}
          {needsRange && files.length > 0 && <label className="range-field"><span>{active === 'organize' ? 'New page order' : 'Pages to ' + (active === 'extract' ? 'keep' : 'remove')}</span><input value={range} onChange={e => setRange(e.target.value)} placeholder={active === 'organize' ? 'e.g. 3, 1, 2' : 'e.g. 1, 3-5'}/><small>{active === 'organize' ? 'List every page once, in your preferred order.' : 'Use commas and ranges to choose pages.'}</small></label>}
          {active === 'rotate' && files.length > 0 && <label className="range-field"><span>Rotation</span><select value={rotation} onChange={e => setRotation(Number(e.target.value))}><option value="90">Turn right 90°</option><option value="180">Turn 180°</option><option value="270">Turn left 90°</option></select></label>}
          {['watermark', 'number'].includes(active) && files.length > 0 && <label className="range-field"><span>{active === 'watermark' ? 'Watermark text' : 'Starting page number'}</span><input value={label} onChange={e => setLabel(e.target.value)} placeholder={active === 'watermark' ? 'e.g. CONFIDENTIAL' : 'e.g. 1'} maxLength={active === 'watermark' ? 60 : 6} /><small>{active === 'watermark' ? 'A light label will be added across each page.' : 'Numbers will be placed at the bottom of each page.'}</small></label>}
          {active === 'watermark' && files.length > 0 && <label className="range-field"><span>Watermark size (pt)</span><input type="number" min="8" max="96" step="1" value={watermarkSize} onChange={e => setWatermarkSize(Number(e.target.value))} /><small>Choose a size from 8 to 96 points.</small></label>}
          {error && <div className="error-message">{error}</div>}
          <div className="workspace-footer"><div className="footer-hint">{files.length ? <><span className="file-count">{files.length} {files.length === 1 ? 'file' : 'files'}</span><span className="dot-divider">·</span><span>{totalSize} total</span>{active === 'merge' && files.length > 1 && <><span className="dot-divider">·</span><span>Drag to reorder</span></>}</> : <><span className="sparkle-mark"><Sparkles size={14}/></span> Simple tools. Satisfying results.</>}</div><button className={`primary-button ${!files.length || busy ? 'button-disabled' : ''}`} onClick={processFiles} disabled={!files.length || busy}>{busy ? <><span className="spinner"/> Preparing preview…</> : <>Preview result <ArrowRight size={16}/></>}</button></div>
        </section>
        {resultPreview && <section className="result-preview-panel"><div className="result-preview-heading"><div><h3>Review before exporting</h3><p>{resultPreview.name}</p><span>{resultPreview.previewLabel}</span></div>{!resultPreview.name.endsWith('.zip') && <a href={resultPreview.url} target="_blank" rel="noreferrer">Open full PDF <ArrowRight size={14}/></a>}</div><PdfPreview file={resultPreview.previewFile} /><button className="export-button" onClick={exportResult}><ArrowDownToLine size={16}/> Export {resultPreview.name.endsWith('.zip') ? 'ZIP' : 'PDF'}</button></section>}
        <div className="bottom-trust"><span><Check size={14}/> Files deleted after processing</span><span className="trust-divider"/><span><LockKeyhole size={13}/> Private &amp; encrypted</span><a href="#privacy">How we handle your files <ArrowRight size={12}/></a></div>
        <section className="tool-section"><div className="section-heading"><div><h3>Pick your next little helper</h3><p>Good things happen when the busywork gets out of the way.</p></div><button className="view-all" onClick={() => setShowAll(v => !v)}>{showAll ? 'Show less' : 'View all'} <ArrowRight size={14}/></button></div><div className="tool-grid">{(showAll ? tools : tools.slice(0, 4)).map(tool => <button className={`tool-card ${active === tool.id ? 'tool-card-active' : ''}`} key={tool.id} onClick={() => selectTool(tool.id)}><span className={`tool-card-icon ${tool.color}`}><tool.icon size={17}/></span><span className="tool-card-text"><strong>{tool.name}</strong><small>{tool.description}</small></span><ArrowRight size={15} className="tool-arrow"/></button>)}</div></section>
        {historyOpen && <section className="recent-panel"><h3>Recent activity</h3>{history.length ? history.map((job, i) => <div className="recent-row" key={job._id || i}><FileText size={16}/><span>{job.fileNames?.join(', ') || 'PDF task'}</span><small>{job.operation} · {new Date(job.createdAt).toLocaleDateString()}</small></div>) : <p>Your recent PDF tasks will show up here.</p>}</section>}
        <footer className="page-footer"><span>Made for the pages between everything.</span><span>© 2026 Paperflow <i>·</i> Made with care</span></footer>
      </div>
    </main>
  </div>;
}

function PdfPreview({ file }) {
  const canvasRef = useRef(null);
  const [status, setStatus] = useState('Loading preview…');
  useEffect(() => {
    let cancelled = false;
    let loadingTask;
    let renderTask;
    async function render() {
      try {
        const data = await file.arrayBuffer();
        loadingTask = pdfjsLib.getDocument({ data });
        const pdf = await loadingTask.promise;
        const page = await pdf.getPage(1);
        const base = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: 188 / base.width });
        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;
        const context = canvas.getContext('2d');
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        renderTask = page.render({ canvasContext: context, viewport });
        await renderTask.promise;
        if (!cancelled) setStatus(`Page 1 of ${pdf.numPages}`);
      } catch {
        if (!cancelled) setStatus('Preview unavailable for this PDF.');
      }
    }
    render();
    return () => { cancelled = true; renderTask?.cancel(); loadingTask?.destroy(); };
  }, [file]);
  return <div className="preview-card"><div className="preview-paper"><canvas ref={canvasRef}/></div><span>{status}</span></div>;
}

function formatSize(bytes) { if (bytes < 1024) return `${bytes} B`; if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(0)} KB`; return `${(bytes / 1024 ** 2).toFixed(1)} MB`; }
createRoot(document.getElementById('root')).render(<App/>);
