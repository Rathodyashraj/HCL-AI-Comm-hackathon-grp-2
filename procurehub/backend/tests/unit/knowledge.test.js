import { describe, it, expect } from 'vitest';
import {
  approxTokens,
  chunkSections,
  embeddingText,
  markdownSections,
  pdfSections,
  plainText,
  splitSection,
} from '../../src/modules/knowledge/chunker.js';
import { metadataSchema } from '../../src/modules/knowledge/documentSource.js';
import {
  buildSources,
  decideConfidence,
  validCitations,
} from '../../src/modules/knowledge/confidence.js';
import { audiencesFor } from '../../src/modules/knowledge/retriever.js';
import { lifecycle } from '../../src/modules/knowledge/documents.service.js';

const MD = `# Meridian Procurement Policy

Applies to every purchase.

## Approval matrix

Approvals depend on the **order value** excluding GST:

| Order value | Who approves |
| --- | --- |
| Up to INR 50,000 | Auto-approved |
| INR 5,00,001 to INR 25,00,000 | Department head, then Finance controller |

## Budget checks

- Remaining = annual budget minus spent.
- Over budget cannot be submitted.
`;

describe('chunker: Markdown sections', () => {
  const sections = markdownSections(MD);

  it('each ## heading becomes a section; text before it is "Overview"; the # title is dropped', () => {
    expect(sections.map((s) => s.section)).toEqual([
      'Overview',
      'Approval matrix',
      'Budget checks',
    ]);
    expect(sections[0].text).toBe('Applies to every purchase.');
  });

  it('keeps tables and lists readable as plain text', () => {
    expect(sections[1].text).toBe(
      [
        'Approvals depend on the order value excluding GST:',
        'Order value | Who approves',
        'Up to INR 50,000 | Auto-approved',
        'INR 5,00,001 to INR 25,00,000 | Department head, then Finance controller',
      ].join('\n'),
    );
    expect(sections[2].text).toBe(
      '- Remaining = annual budget minus spent.\n- Over budget cannot be submitted.',
    );
  });

  it('strips inline Markdown', () => {
    expect(plainText('**Net 30** and `code` and [policy](http://x) and _note_')).toBe(
      'Net 30 and code and policy and note',
    );
  });
});

describe('chunker: splitting long sections', () => {
  it('a short section stays one chunk with its heading', () => {
    const chunks = chunkSections(markdownSections(MD), { maxTokens: 400, overlapTokens: 50 });
    expect(chunks.map((c) => [c.chunkNo, c.section])).toEqual([
      [1, 'Overview'],
      [2, 'Approval matrix'],
      [3, 'Budget checks'],
    ]);
    expect(chunks[1].tokenCount).toBe(approxTokens(chunks[1].text));
  });

  it('a long section is split into ~400-token pieces that overlap by ~50 tokens, all keeping the heading', () => {
    const text = Array.from({ length: 900 }, (_, i) => `w${i}`).join(' ');
    const pieces = splitSection(
      { section: 'Approval matrix', text },
      { maxTokens: 400, overlapTokens: 50 },
    );
    expect(pieces.length).toBe(4);
    for (const p of pieces) {
      expect(p.section).toBe('Approval matrix');
      expect(approxTokens(p.text)).toBeLessThanOrEqual(400);
    }
    const first = pieces[0].text.split(/\s+/);
    const second = pieces[1].text.split(/\s+/);
    const overlap = first.filter((w) => second.includes(w)).length;
    expect(overlap).toBeGreaterThanOrEqual(30);
    expect(overlap).toBeLessThanOrEqual(45);
  });

  it('does not cut table rows in half', () => {
    const rows = Array.from({ length: 120 }, (_, i) => `INR ${i},000 | Department head ${i}`).join(
      '\n',
    );
    const pieces = splitSection(
      { section: 'Matrix', text: rows },
      { maxTokens: 400, overlapTokens: 50 },
    );
    expect(pieces.length).toBeGreaterThan(1);
    for (const p of pieces)
      for (const line of p.text.split('\n'))
        expect(line).toMatch(/^INR \d+,000 \| Department head \d+$/);
  });

  it('embeds "title > section: text"', () => {
    expect(
      embeddingText('Returns and Warranty', {
        section: 'Warranty periods',
        text: 'VL-14: 3 years.',
      }),
    ).toBe('Returns and Warranty > Warranty periods: VL-14: 3 years.');
  });
});

describe('chunker: PDF pages', () => {
  it('each page is a section headed by its first line', () => {
    expect(
      pdfSections([
        { text: 'Overview\nA 14-inch business laptop.\n' },
        { text: '  \n' },
        { text: 'Warranty and support\n3-year on-site warranty.\nTechnician within 3 days.' },
      ]),
    ).toEqual([
      { section: 'Overview', text: 'A 14-inch business laptop.' },
      {
        section: 'Warranty and support',
        text: '3-year on-site warranty.\nTechnician within 3 days.',
      },
    ]);
  });
});

describe('document metadata', () => {
  const valid = {
    title: 'Meridian Trade Terms',
    doc_type: 'trade_terms',
    version: 2026.1,
    effective_date: new Date('2026-04-01T00:00:00Z'),
    expiry_date: '2027-03-31',
    organization: 'MI-00418',
    audience: ['BUYER', 'FINANCE'],
  };

  it('accepts front matter (YAML dates and numeric versions included)', () => {
    expect(metadataSchema.parse(valid)).toMatchObject({
      doc_type: 'TRADE_TERMS',
      version: '2026.1',
      effective_date: '2026-04-01',
      expiry_date: '2027-03-31',
    });
    expect(metadataSchema.parse({ ...valid, expiry_date: null, organization: null })).toMatchObject(
      {
        expiry_date: null,
        organization: null,
      },
    );
  });

  it('rejects an unknown audience, missing audience and an expiry before the start', () => {
    expect(metadataSchema.safeParse({ ...valid, audience: ['EVERYONE'] }).success).toBe(false);
    expect(metadataSchema.safeParse({ ...valid, audience: [] }).success).toBe(false);
    const bad = metadataSchema.safeParse({ ...valid, expiry_date: '2026-01-01' });
    expect(bad.error.issues[0].message).toBe(
      'The expiry date must be on or after the effective date.',
    );
  });
});

describe('confidence rules (decided by code)', () => {
  const thresholds = { highScore: 0.8, minScore: 0.65 };
  const decide = (o) =>
    decideConfidence({ thresholds, answerable: true, directlyStated: true, ...o });

  it('HIGH: top score >= 0.80 and directly stated, no follow-up', () => {
    expect(decide({ topScore: 0.86, citedScores: [0.86] })).toEqual({
      confidence: 'HIGH',
      notFound: false,
      followUpRequired: false,
    });
  });

  it('MEDIUM: score between 0.65 and 0.80, or not directly stated', () => {
    expect(decide({ topScore: 0.72, citedScores: [0.72, 0.7] }).confidence).toBe('MEDIUM');
    expect(
      decide({ topScore: 0.9, citedScores: [0.9, 0.85], directlyStated: false }),
    ).toMatchObject({
      confidence: 'MEDIUM',
      followUpRequired: true,
    });
  });

  it('LOW: only one weak excerpt supports the answer', () => {
    expect(decide({ topScore: 0.7, citedScores: [0.7] })).toMatchObject({
      confidence: 'LOW',
      notFound: false,
      followUpRequired: true,
    });
  });

  it('not found: under 0.65, not answerable, or nothing cited', () => {
    for (const o of [
      { topScore: 0.6, citedScores: [0.6] },
      { topScore: 0.9, citedScores: [0.9], answerable: false },
      { topScore: 0.9, citedScores: [] },
    ]) {
      expect(decide(o)).toEqual({ confidence: 'LOW', notFound: true, followUpRequired: true });
    }
  });

  it('only citations of excerpts that were sent count', () => {
    expect(validCitations([7, 2, 2, 0, 1.5, 5], 5)).toEqual([2, 5]);
    expect(validCitations(undefined, 5)).toEqual([]);
  });

  it('sources are unique document + section + version, built from the cited chunks', () => {
    const chunk = (title, section, version) => ({ title, section, version });
    expect(
      buildSources([
        chunk('Policy', 'Approval matrix', '2026.2'),
        chunk('Policy', 'Approval matrix', '2026.2'),
        chunk('Policy', 'Approval timelines', '2026.2'),
      ]),
    ).toEqual([
      { document: 'Policy', section: 'Approval matrix', version: '2026.2' },
      { document: 'Policy', section: 'Approval timelines', version: '2026.2' },
    ]);
  });
});

describe('audiences and document lifecycle', () => {
  it('maps roles to audiences; company users never get STAFF', () => {
    expect(audiencesFor(['BUYER'])).toEqual(['BUYER']);
    expect(audiencesFor(['APPROVER'])).toEqual(['APPROVER']);
    expect(audiencesFor(['MANAGER'])).toEqual(['APPROVER']);
    expect(audiencesFor(['FINANCE'])).toEqual(['FINANCE']);
    expect(audiencesFor(['ADMIN', 'BUYER']).sort()).toEqual(['APPROVER', 'BUYER', 'FINANCE']);
  });

  it('labels documents in force, expired, superseded or scheduled', () => {
    const d = (iso) => new Date(`${iso}T00:00:00Z`);
    const base = { title: 'Policy', organizationId: 'm', status: 'APPROVED', expiryDate: null };
    const v2025 = { ...base, id: 'a', effectiveDate: d('2025-04-01'), expiryDate: d('2026-03-31') };
    const v2026 = { ...base, id: 'b', effectiveDate: d('2026-04-01') };
    const v2027 = { ...base, id: 'c', effectiveDate: d('2027-04-01') };
    const old = { ...base, id: 'e', effectiveDate: d('2024-01-01') };
    const all = [v2025, v2026, v2027, old];
    const day = d('2026-11-25');
    expect(lifecycle(v2025, all, day)).toBe('EXPIRED');
    expect(lifecycle(v2026, all, day)).toBe('IN_FORCE');
    expect(lifecycle(v2027, all, day)).toBe('SCHEDULED');
    expect(lifecycle(old, all, day)).toBe('SUPERSEDED');
  });
});
