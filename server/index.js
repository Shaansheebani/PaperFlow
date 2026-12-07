import express from 'express';
import 'dotenv/config';
import cors from 'cors';
import multer from 'multer';
import JSZip from 'jszip';
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';
import mongoose from 'mongoose';
import Job from './models/Job.js';

const app = express();
const port = process.env.PORT || 4000;
const allowedOrigins = (process.env.CLIENT_ORIGINS || process.env.CLIENT_ORIGIN || 'http://localhost:5173').split(',').map(origin => origin.trim()).filter(Boolean);
app.use(cors({ origin(origin, callback) { callback(null, !origin || allowedOrigins.includes(origin)); } }));
app.use(express.json());
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 40 * 1024 * 1024, files: 30 } });

app.get('/api/health', (_req, res) => res.json({ ok: true }));
app.get('/api/history', async (_req, res) => {
  if (mongoose.connection.readyState !== 1) return res.json([]);
  try { res.json(await Job.find().sort({ createdAt: -1 }).limit(8).lean()); }
  catch { res.json([]); }
});

app.post('/api/pdf', upload.array('files', 30), async (req, res) => {
  const files = req.files || [];
  const { operation, pageRanges, rotation, label, watermarkSize } = req.body;
  try {
    if (!files.length) return res.status(400).json({ error: 'Add at least one PDF to get started.' });
    if (files.some(file => file.mimetype !== 'application/pdf' && !file.originalname.toLowerCase().endsWith('.pdf'))) {
      return res.status(400).json({ error: 'Only PDF files are supported.' });
    }
    const docs = await Promise.all(files.map(f => PDFDocument.load(f.buffer, { ignoreEncryption: false })));
    let output;
    let name = 'paperflow.pdf';
    let contentType = 'application/pdf';

    if (operation === 'merge') {
      const merged = await PDFDocument.create();
      for (const doc of docs) {
        const pages = await merged.copyPages(doc, doc.getPageIndices());
        pages.forEach(page => merged.addPage(page));
      }
      output = await merged.save(); name = 'merged-document.pdf';
    } else if (operation === 'split') {
      const zip = new JSZip();
      let pageNumber = 1;
      for (const doc of docs) {
        for (const index of doc.getPageIndices()) {
          const single = await PDFDocument.create();
          const [page] = await single.copyPages(doc, [index]); single.addPage(page);
          zip.file(`page-${String(pageNumber++).padStart(3, '0')}.pdf`, await single.save());
        }
      }
      output = await zip.generateAsync({ type: 'nodebuffer' }); name = 'split-pages.zip'; contentType = 'application/zip';
    } else if (operation === 'rotate') {
      for (const doc of docs) for (const page of doc.getPages()) page.setRotation(degrees((page.getRotation().angle + Number(rotation || 90)) % 360));
      output = await docs[0].save(); name = files[0].originalname;
    } else if (operation === 'extract' || operation === 'delete') {
      const source = docs[0];
      const requested = parseRanges(pageRanges || '', source.getPageCount());
      const selected = operation === 'extract' ? requested : source.getPageIndices().filter(i => !requested.includes(i));
      if (!selected.length) return res.status(400).json({ error: 'That selection would leave the document with no pages.' });
      const result = await PDFDocument.create();
      (await result.copyPages(source, selected)).forEach(page => result.addPage(page));
      output = await result.save(); name = operation === 'extract' ? 'extracted-pages.pdf' : 'pages-removed.pdf';
    } else if (operation === 'organize') {
      const source = docs[0];
      const order = String(pageRanges || '').split(',').map(n => Number(n.trim()) - 1);
      if (order.length !== source.getPageCount() || order.some(i => !Number.isInteger(i) || i < 0 || i >= source.getPageCount()) || new Set(order).size !== order.length) {
        return res.status(400).json({ error: `Enter each page number from 1 to ${source.getPageCount()} once, separated by commas.` });
      }
      const result = await PDFDocument.create();
      (await result.copyPages(source, order)).forEach(page => result.addPage(page));
      output = await result.save(); name = 'reordered-pages.pdf';
    } else if (operation === 'watermark' || operation === 'number') {
      const doc = docs[0];
      const font = await doc.embedFont(StandardFonts.Helvetica);
      const text = operation === 'watermark' ? String(label || '').trim() : '';
      if (operation === 'watermark' && !text) return res.status(400).json({ error: 'Enter the watermark text to add.' });
      const size = Number(watermarkSize || 32);
      if (operation === 'watermark' && (!Number.isFinite(size) || size < 8 || size > 96)) return res.status(400).json({ error: 'Choose a watermark size from 8 to 96 points.' });
      const firstPage = Number.parseInt(label, 10);
      if (operation === 'number' && (!Number.isInteger(firstPage) || firstPage < 0 || firstPage > 999999)) return res.status(400).json({ error: 'Enter a starting page number from 0 to 999999.' });
      doc.getPages().forEach((page, index) => {
        const { width, height } = page.getSize();
        if (operation === 'watermark') page.drawText(text, { x: width * .12, y: height * .48, size, font, color: rgb(.45, .5, .47), opacity: .26, rotate: degrees(-35) });
        else { const value = String(firstPage + index); page.drawText(value, { x: width / 2 - font.widthOfTextAtSize(value, 10) / 2, y: 20, size: 10, font, color: rgb(.35, .37, .35) }); }
      });
      output = await doc.save(); name = operation === 'watermark' ? 'watermarked.pdf' : 'numbered-pages.pdf';
    } else {
      return res.status(400).json({ error: 'Choose a supported PDF task.' });
    }

    if (mongoose.connection.readyState === 1) Job.create({ operation, fileNames: files.map(f => f.originalname) }).catch(() => {});
    res.set({ 'Content-Type': contentType, 'Content-Disposition': `attachment; filename="${name}"` });
    res.send(Buffer.from(output));
  } catch (error) {
    const message = error?.message?.toLowerCase().includes('encrypted')
      ? 'This PDF is password protected. Unlock it before editing.'
      : 'We couldn’t read that PDF. Try a different file or check that it isn’t password protected.';
    res.status(422).json({ error: message });
  }
});

if (process.env.MONGODB_URI) mongoose.connect(process.env.MONGODB_URI).catch(err => console.warn('MongoDB unavailable; history is disabled.', err.message));
app.listen(port, () => console.log(`Paperflow API listening on ${port}`));

function parseRanges(input, pageCount) {
  const pages = new Set();
  for (const part of input.split(',').map(v => v.trim()).filter(Boolean)) {
    const match = part.match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!match) throw new Error('Use page numbers like 1, 3-5.');
    const start = Number(match[1]); const end = Number(match[2] || start);
    if (start < 1 || end < start || end > pageCount) throw new Error(`Choose pages from 1 to ${pageCount}.`);
    for (let page = start; page <= end; page++) pages.add(page - 1);
  }
  if (!pages.size) throw new Error('Enter the page numbers to change.');
  return [...pages].sort((a, b) => a - b);
}
