import { z } from 'zod';
import { business } from '../../config/business.js';

const { maxNeeds } = business.ai.assistant;

// ---------- request ----------

export const assistantRequestSchema = z.object({
  message: z
    .string({ error: 'Please type what you need.' })
    .trim()
    .min(3, 'Please describe what you need in a few words.')
    .max(1000, 'Please keep the request under 1,000 characters.'),
  sessionId: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_-]{8,64}$/, 'Session id is not valid.')
    .optional(),
});

// ---------- model call 1: extract_need ----------
// Numbers here are only what the buyer typed (quantities, rupee limits). Code checks each one
// against the buyer's own text before using it (grounding.js), and does all the maths itself.

const needSchema = z.object({
  category: z.string().trim().max(100).nullable(),
  keywords: z.array(z.string().trim().max(60)).max(10),
  quantity: z.number().nullable(),
  maxUnitPrice: z.number().nullable(), // whole rupees per unit, as the buyer stated it
  specs: z.array(z.string().trim().max(100)).max(10),
});

export const extractSchema = z.object({
  needs: z.array(needSchema).max(maxNeeds),
  budget: z.number().nullable(), // whole rupees, excluding GST, as the buyer stated it
  requiredBy: z.string().max(20).nullable(), // YYYY-MM-DD
  location: z.string().trim().max(120).nullable(),
  missing: z.array(z.string().max(40)).max(10),
});

// ---------- model call 2: choose ----------

export const chooseSchema = z.object({
  choices: z
    .array(
      z.object({
        needIndex: z.number().int().min(0),
        sku: z.string().max(40),
        reason: z.string().max(300),
      }),
    )
    .max(maxNeeds),
});

// ---------- response contract (brief H1 + warnings, unmatched, fallback) ----------
// Amounts are whole rupees for readability (the brief's contract); the database keeps paise.

const rupees = z.number().finite();
const availability = z.enum(['IN_STOCK', 'LOW_STOCK', 'OUT_OF_STOCK']);

const recommendationSchema = z.object({
  sku: z.string(),
  productName: z.string(),
  category: z.string(),
  quantity: z.number().int().positive(),
  unit: z.string(),
  unitPrice: rupees,
  lineTotal: rupees,
  reason: z.string(),
  availability,
  leadTimeDays: z.number().int().min(0),
  split: z
    .object({
      now: z.number().int().min(0),
      later: z.number().int().positive(),
      laterDate: z.string(),
    })
    .optional(),
  maxUnitPrice: rupees.nullable(),
  aboveLimitBy: rupees.nullable(), // per unit, when the tier price is above the buyer's limit
});

const unmatchedSchema = z.object({
  need: z.string(),
  quantity: z.number().int().positive().nullable(),
  maxUnitPrice: rupees.nullable(),
  message: z.string(),
  closest: z
    .object({
      sku: z.string(),
      productName: z.string(),
      unitPrice: rupees,
      aboveLimitBy: rupees,
    })
    .nullable(),
  quoteRequest: z.object({ approver: z.string() }).nullable(),
});

const catalogResultSchema = z.object({
  sku: z.string(),
  productName: z.string(),
  category: z.string(),
  quantity: z.number().int().positive(),
  unitPrice: rupees,
  availability,
  leadTimeDays: z.number().int().min(0),
});

export const assistantResponseSchema = z.object({
  sessionId: z.string(),
  interpretedRequirement: z.string(),
  quantity: z.number().int().min(0),
  budget: rupees.nullable(),
  budgetSource: z.enum(['STATED', 'COST_CENTER', 'NONE']),
  recommendations: z.array(recommendationSchema),
  orderSubtotal: rupees,
  withinBudget: z.boolean().nullable(),
  budgetDifference: rupees.nullable(), // budget - subtotal; negative when over
  warnings: z.array(z.string()),
  unmatched: z.array(unmatchedSchema),
  clarifyingQuestion: z.string().nullable(),
  fallback: z.boolean(),
  catalogResults: z.array(catalogResultSchema), // only filled when fallback is true
});
