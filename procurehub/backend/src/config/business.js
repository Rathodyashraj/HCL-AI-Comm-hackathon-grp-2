// Business rates and limits. Services read these; never hard-code them elsewhere.
// The approval matrix itself lives in the approval_rules table (seeded, version 2026.2).

export const business = Object.freeze({
  gstRateBp: 1800, // GST 18%, in basis points
  priceToleranceBp: 100, // three-way match: invoice price may be up to +1% over the PO
  lowStockThreshold: 20, // IN_STOCK at 20 or more, LOW_STOCK 1 to 19
  maxLineQuantity: 10000, // most units of one SKU on a cart or requisition line
  approvalDueHours: 48, // each approval step is due within 48 h
  approvalReminderHours: 24, // reminder notification after 24 h
  duplicateWindowDays: 30, // duplicate-order warning looks back 30 days
  damageReportHours: 48, // damage must be reported within 48 h of receipt
  offContractApproverTitle: 'PROCUREMENT_MANAGER', // added to the route for off-contract lines
  approvalMatrixVersion: '2026.2',

  auth: Object.freeze({
    sessionHours: 8, // JWT and cookie lifetime
    maxFailedLogins: 5, // failures before the account is locked
    lockMinutes: 15,
    bcryptCost: 12,
  }),

  ai: Object.freeze({
    timeoutMs: 8000, // per model call
    retryDelayMs: 500, // wait before the one retry (invalid output or HTTP 5xx)
    rateLimitedRetryDelayMs: 1500, // wait before the one retry after HTTP 429
    temperature: 0.2,
    requestsPerMinute: 20, // per user, on the AI routes
    embeddingDimensions: 384,
    // AI-B knowledge assistant. Scores are cosine similarity (0 to 1) with bge-small-en-v1.5.
    // Tuned on the evidence questions (docs/ai-evidence/retrieval-settings.md): this model
    // scores relevant matches 0.68 to 0.87 and off-topic questions up to about 0.66, so the
    // brief's 0.80 "high" was lowered to 0.67; the 0.65 "not found" cut-off is kept.
    retrieval: Object.freeze({
      topK: 5, // chunks retrieved and sent to the model
      highScore: 0.67, // top score at or above this (and directly stated) -> HIGH confidence
      minScore: 0.65, // top score below this -> "not found", without calling the model
      chunkTokens: 400, // longer sections are split...
      overlapTokens: 50, // ...with this much overlap; each piece keeps its heading
      sessionTurns: 3, // earlier questions kept for follow-ups
      sessionTtlMinutes: 30,
      maxSessions: 1000,
      uploadMaxBytes: 5 * 1024 * 1024, // admin document upload
    }),
    assistant: Object.freeze({
      shortlistSize: 5, // contract items per need sent to the model to choose from
      fallbackResults: 10, // catalogue results shown when the assistant falls back
      maxNeeds: 8, // most separate items in one request
      // Price limits: when no item is within the buyer's limit, the closest one is still
      // recommended (flagged above the limit) if it is at most this much over (2%);
      // otherwise it is reported as unmatched with a quote-request offer.
      nearLimitBp: 200,
      sessionTurns: 3, // earlier turns kept per chat session
      sessionTtlMinutes: 30,
      maxSessions: 1000, // in-memory cap; the oldest sessions are dropped first
    }),
  }),
});
