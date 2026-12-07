// Local sentence embeddings with bge-small-en-v1.5 (384 dimensions), via @huggingface/transformers.
// The model is downloaded once (about 35 MB) and cached; after that it runs offline.
// Vectors are L2-normalised, so cosine similarity = dot product (pgvector `<=>` works directly).
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from '../config/env.js';
import { business } from '../config/business.js';

// bge v1.5 recommends this prefix for search queries (not for the stored passages).
export const QUERY_PREFIX = 'Represent this sentence for searching relevant passages: ';

const here = dirname(fileURLToPath(import.meta.url));
const defaultCacheDir = resolve(here, '../../.cache/models');

let extractorPromise = null;
let fakeEmbedder = null;

/** Tests can replace the model with a fake: (texts) => number[][]. Pass null to restore. */
export function setEmbedder(fn) {
  fakeEmbedder = fn;
}

async function loadExtractor() {
  const transformers = await import('@huggingface/transformers');
  transformers.env.cacheDir = env.MODEL_CACHE_DIR ?? defaultCacheDir;
  return transformers.pipeline('feature-extraction', env.EMBEDDING_MODEL, { dtype: 'q8' });
}

/** Embeds passages (document chunks). Returns number[384][]. */
export async function embed(texts) {
  if (texts.length === 0) return [];
  if (fakeEmbedder) return fakeEmbedder(texts);
  extractorPromise ??= loadExtractor().catch((err) => {
    extractorPromise = null; // let a later call try again (e.g. after the network comes back)
    throw err;
  });
  const extractor = await extractorPromise;
  // bge uses the [CLS] token as the sentence vector.
  const output = await extractor(texts, { pooling: 'cls', normalize: true });
  const vectors = output.tolist();
  for (const v of vectors) {
    if (v.length !== business.ai.embeddingDimensions) {
      throw new Error(
        `Embedding has ${v.length} dimensions; expected ${business.ai.embeddingDimensions}. Check EMBEDDING_MODEL.`,
      );
    }
  }
  return vectors;
}

/** Embeds one search query (with the bge query prefix). */
export async function embedQuery(text) {
  const [vector] = await embed([QUERY_PREFIX + text]);
  return vector;
}

/** pgvector literal: [0.1,0.2,...] */
export const toPgVector = (vector) => `[${vector.join(',')}]`;
