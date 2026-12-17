import { z } from 'zod';
import {
  cnpjSchema,
  cpfSchema,
  emailSchema,
  isoDateSchema,
  passwordSchema,
  personNameSchema,
} from '../../shared/validation/commonSchemas.js';

export const registerCustomerSchema = z
  .object({
    name: personNameSchema,
    email: emailSchema,
    password: passwordSchema,
    document: cpfSchema.optional(),
    phone: z.string().trim().regex(/^\+?[\d\s()-]{10,20}$/, 'Telefone inválido.').optional(),
    birthDate: isoDateSchema.optional(),
    marketingOptIn: z.boolean().default(false),
    acceptedTerms: z.literal(true, { errorMap: () => ({ message: 'É preciso aceitar os termos de uso.' }) }),
  })
  .strict();

export const registerBusinessSchema = z
  .object({
    companyName: z.string().trim().min(2).max(80),
    companyDocument: cnpjSchema,
    category: z.string().trim().max(40).optional(),
    city: z.string().trim().max(60).optional(),
    ownerName: personNameSchema,
    email: emailSchema,
    password: passwordSchema,
    acceptedTerms: z.literal(true, { errorMap: () => ({ message: 'É preciso aceitar os termos de uso.' }) }),
  })
  .strict();

export const loginSchema = z
  .object({
    email: emailSchema,
    password: z.string().min(1).max(128),
    accountType: z.enum(['customer', 'business']),
  })
  .strict();

export type RegisterCustomerInput = z.infer<typeof registerCustomerSchema>;
export type RegisterBusinessInput = z.infer<typeof registerBusinessSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
