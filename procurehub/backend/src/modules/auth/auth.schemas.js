import { z } from 'zod';
import { STATE_NAMES, gstinErrors, panErrors, panMatchesGstin, stateForGstin } from './gstin.js';

export const COMPANY_TYPES = [
  'PRIVATE_LIMITED',
  'PUBLIC_LIMITED',
  'LLP',
  'PARTNERSHIP',
  'PROPRIETORSHIP',
  'HUF',
  'TRUST',
  'GOVERNMENT',
];
export const PAYMENT_TERMS_DAYS = [15, 30, 45, 60];

/** Adds each message from a rule function as a Zod issue. */
const rule = (errorsFn) => (value, ctx) => {
  for (const message of errorsFn(value)) ctx.addIssue({ code: 'custom', message });
};

const upperTrim = z.string().trim().toUpperCase();

export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters.')
  .max(128, 'Password must be at most 128 characters.')
  .regex(/[A-Z]/, 'Password needs an upper-case letter.')
  .regex(/[a-z]/, 'Password needs a lower-case letter.')
  .regex(/[0-9]/, 'Password needs a digit.')
  .regex(/[^A-Za-z0-9]/, 'Password needs a symbol, for example @ or #.');

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email('Enter a valid email address.').max(254));

// Indian mobile: 10 digits starting 6 to 9; an optional +91 / 0 prefix and spaces are removed.
const mobileSchema = z
  .string()
  .transform((v) => v.replace(/[\s-]/g, '').replace(/^(\+91|91|0)(?=\d{10}$)/, ''))
  .pipe(z.string().regex(/^[6-9][0-9]{9}$/, 'Enter a 10-digit Indian mobile number.'));

const companySchema = z
  .object({
    legalName: z
      .string()
      .trim()
      .min(3, 'Enter the legal name as on the GST certificate.')
      .max(200, 'Legal name is too long.'),
    companyType: z.enum(COMPANY_TYPES, 'Choose a company type.'),
    gstin: upperTrim.superRefine(rule(gstinErrors)),
    pan: upperTrim.superRefine(rule(panErrors)),
    state: z.enum(STATE_NAMES, 'Choose a state.'),
    address: z
      .string()
      .trim()
      .min(10, 'Address must be at least 10 characters. Include street, city and PIN code.')
      .max(500, 'Address is too long.'),
    paymentTermsDays: z.coerce
      .number()
      .refine(
        (v) => PAYMENT_TERMS_DAYS.includes(v),
        'Choose payment terms of 15, 30, 45 or 60 days.',
      ),
  })
  .superRefine((c, ctx) => {
    // Cross-field checks only once both values are individually valid.
    if (gstinErrors(c.gstin).length || panErrors(c.pan).length) return;
    if (!panMatchesGstin(c.pan, c.gstin)) {
      ctx.addIssue({
        code: 'custom',
        path: ['pan'],
        message: `PAN must match characters 3 to 12 of the GSTIN (${c.gstin.slice(2, 12)}).`,
      });
    }
    const gstState = stateForGstin(c.gstin);
    if (gstState !== c.state) {
      ctx.addIssue({
        code: 'custom',
        path: ['state'],
        message: `The GSTIN starts with ${c.gstin.slice(0, 2)}, which is ${gstState}, not ${c.state}.`,
      });
    }
  });

const adminSchema = z.object({
  name: z.string().trim().min(2, 'Enter your full name.').max(100, 'Name is too long.'),
  email: emailSchema,
  mobile: mobileSchema,
  password: passwordSchema,
});

export const registerSchema = z.object({
  company: companySchema,
  admin: adminSchema,
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Enter your password.').max(128),
});

export const orgIdParamsSchema = z.object({
  orgId: z.uuid('Organization id is not valid.'),
});
