// Confidence and sources for AI-B (pure). Both are decided by code, never by the model.
//
//   top score >= high and the answer is directly stated   -> HIGH,   no follow-up
//   top score between min and high, or not directly stated -> MEDIUM (LOW if only one weak
//                                                             excerpt supports it), follow-up
//   top score < min, not answerable, or nothing cited      -> not found, follow-up

export const NOT_FOUND_ANSWER =
  "The approved documents don't cover this. Shall I send your question to your account manager?";

/**
 * @param topScore       best retrieval score
 * @param citedScores    scores of the excerpts the answer cites (valid ones only)
 * @param answerable     the model says the excerpts answer the question
 * @param directlyStated the model says the answer is stated in so many words
 * @param thresholds     { highScore, minScore }
 */
export function decideConfidence({
  topScore,
  citedScores,
  answerable,
  directlyStated,
  thresholds,
}) {
  const { highScore, minScore } = thresholds;
  if (topScore < minScore || !answerable || citedScores.length === 0) {
    return { confidence: 'LOW', notFound: true, followUpRequired: true };
  }
  if (topScore >= highScore && directlyStated) {
    return { confidence: 'HIGH', notFound: false, followUpRequired: false };
  }
  if (citedScores.length === 1 && citedScores[0] < highScore) {
    return { confidence: 'LOW', notFound: false, followUpRequired: true };
  }
  return { confidence: 'MEDIUM', notFound: false, followUpRequired: true };
}

/** Excerpt numbers the model cited that were actually sent (1-based), unique, in order. */
export function validCitations(cited, excerptCount) {
  const seen = new Set();
  for (const n of cited ?? []) {
    if (Number.isInteger(n) && n >= 1 && n <= excerptCount) seen.add(n);
  }
  return [...seen];
}

/** Sources for the response, built from the cited chunks: unique document + section + version. */
export function buildSources(chunks) {
  const seen = new Set();
  const sources = [];
  for (const c of chunks) {
    const key = `${c.title}|${c.section}|${c.version}`;
    if (seen.has(key)) continue;
    seen.add(key);
    sources.push({ document: c.title, section: c.section, version: c.version });
  }
  return sources;
}
