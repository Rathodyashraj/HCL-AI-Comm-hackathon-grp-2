// A deterministic, offline stand-in for the embedding model, used by every test run.
// Each text becomes a vector of procurement "topics" (approval, payment, delivery, ...), counted
// from word stems, plus a small hashed weight for every word (so texts without any topic only
// match through shared words). Two texts are similar when they talk about the same topics, so
// tests can predict what retrieval finds:
//   "Who approves an order of 15 lakh?"  -> approval topic -> the approval policy
//   "Do you accept a letter of credit?"  -> no topic       -> nothing relevant (not found)
import { setEmbedder } from '../../src/ai/embeddings.js';

const TOPICS = [
  ['approv', 'matrix', 'cfo'],
  ['payment', 'pay', 'net', 'due'],
  ['deliver', 'lead', 'ship', 'receipt', 'grn', 'backorder', 'stock'],
  ['return', 'warrant', 'repair', 'claim'],
  ['invoice', 'match', 'toleranc', 'hold', 'varianc'],
  ['laptop', 'vl-14', 'processor', 'ram', 'battery', 'dock'],
  ['budget', 'cost'],
  ['travel', 'hotel', 'flight'],
];
const DIMENSIONS = 384;
const WORD_WEIGHT = 0.1;

/** Small stable hash of a word into the dimensions after the topics. */
function wordDimension(word) {
  let h = 0;
  for (const ch of word) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return TOPICS.length + (h % (DIMENSIONS - TOPICS.length));
}

export function topicVector(text) {
  const v = new Array(DIMENSIONS).fill(0);
  for (const word of String(text)
    .toLowerCase()
    .split(/[^a-z0-9-]+/)
    .filter(Boolean)) {
    v[wordDimension(word)] += WORD_WEIGHT;
    TOPICS.forEach((stems, i) => {
      if (stems.some((s) => word.startsWith(s))) v[i] += 1;
    });
  }
  if (v.every((x) => x === 0)) v[DIMENSIONS - 1] = 1;
  const norm = Math.sqrt(v.reduce((s, x) => s + x * x, 0));
  return v.map((x) => x / norm);
}

export const topicEmbedder = async (texts) => texts.map(topicVector);

export function useTopicEmbedder() {
  setEmbedder(topicEmbedder);
}
