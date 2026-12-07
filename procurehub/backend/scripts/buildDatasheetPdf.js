// npm run knowledge:pdf
// Builds knowledge/vl-14-datasheet.pdf from knowledge/sources/vl-14-datasheet.md, to prove PDF
// ingest. Each "## Section" becomes one page whose first line is the section heading (that is
// how ingest finds sections in a PDF). The front matter goes to vl-14-datasheet.pdf.json.
import { createWriteStream, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import matter from 'gray-matter';
import PDFDocument from 'pdfkit';

const knowledgeDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../knowledge');
const source = readFileSync(resolve(knowledgeDir, 'sources/vl-14-datasheet.md'), 'utf8');
const { data: meta, content } = matter(source);

const sections = content
  .split(/^## /m)
  .slice(1)
  .map((block) => {
    const [heading, ...rest] = block.split('\n');
    return { heading: heading.trim(), text: rest.join('\n').trim() };
  });

const pdfPath = resolve(knowledgeDir, 'vl-14-datasheet.pdf');
const doc = new PDFDocument({ size: 'A4', margin: 56, info: { Title: meta.title } });
doc.pipe(createWriteStream(pdfPath));
sections.forEach((s, i) => {
  if (i > 0) doc.addPage();
  doc.font('Helvetica-Bold').fontSize(18).text(s.heading);
  doc.moveDown(0.6);
  doc.font('Helvetica').fontSize(11).text(s.text, { lineGap: 3 });
});
doc.end();

writeFileSync(`${pdfPath}.json`, `${JSON.stringify(meta, null, 2)}\n`);
console.log(`Wrote ${pdfPath} (${sections.length} pages) and its metadata.`);
