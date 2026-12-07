// Loads the approved documents in procurehub/knowledge (Markdown with front matter, and the
// VL-14 datasheet PDF with its .pdf.json metadata), chunks and embeds them.
// If embedding fails (e.g. the model cannot be downloaded offline), the document is saved as
// FAILED and the seed carries on; an admin can re-index it later from the Documents page.
import { readdir } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { loadSeedDocument, PROJECT_ROOT } from '../../src/modules/knowledge/documentSource.js';
import {
  documentData,
  markFailed,
  prepareChunks,
  saveChunks,
} from '../../src/modules/knowledge/ingest.js';

const KNOWLEDGE_DIR = join(PROJECT_ROOT, 'knowledge');

export async function seedKnowledge(db, { orgs }, log = console.log) {
  const orgIdByCode = Object.fromEntries(Object.values(orgs).map((o) => [o.orgCode, o.id]));
  const files = (await readdir(KNOWLEDGE_DIR))
    .filter((f) => ['.md', '.pdf'].includes(extname(f).toLowerCase()))
    .sort();

  const documents = {};
  let failed = 0;
  for (const file of files) {
    const { meta, sections } = await loadSeedDocument(join(KNOWLEDGE_DIR, file));
    const organizationId = meta.organization ? orgIdByCode[meta.organization] : null;
    if (meta.organization && !organizationId) {
      throw new Error(`${file}: unknown organization ${meta.organization}`);
    }
    const document = await db.knowledgeDocument.create({
      data: documentData(meta, { organizationId, sourceFile: `knowledge/${file}` }),
    });
    documents[file] = document;
    try {
      await saveChunks(db, document, await prepareChunks(meta.title, sections));
    } catch (err) {
      failed += 1;
      await markFailed(db, document.id, err);
      log(`    ! could not index ${file}: ${err.message}`);
    }
  }

  // The VL-14 product page links to its datasheet.
  const datasheet = documents['vl-14-datasheet.pdf'];
  if (datasheet) {
    await db.catalogItem.update({
      where: { sku: 'VL-14' },
      data: { datasheetDocId: datasheet.id },
    });
  }
  if (failed) log(`    ! ${failed} document(s) not indexed; re-index them from Admin > Documents.`);
  return { documents };
}
