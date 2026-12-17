import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { collections } from '../../infra/database/collections.js';
import { notFound } from '../../shared/errors/appError.js';
import { blindIndex } from '../../shared/security/cryptoUtils.js';
import { cpfSchema, emailSchema, moneyCentsSchema } from '../../shared/validation/commonSchemas.js';
import { getCompanyBalances } from '../loyalty/cardService.js';
import { earnStampsForPurchase, reversePurchase } from '../loyalty/stampService.js';
import { getIntegrationContext, requireIntegration } from './integrationAuth.js';

const externalPurchaseIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .regex(/^[\w\-.:]+$/, 'Use apenas letras, números, -, _, . e :');

const customerIdentifierSchema = z
  .object({
    document: cpfSchema.optional(),
    customerCode: z.string().trim().toUpperCase().regex(/^FDZ[A-Z2-9]{6}$/).optional(),
    email: emailSchema.optional(),
  })
  .strict()
  .refine((customer) => customer.document || customer.customerCode || customer.email, {
    message: 'Informe document (CPF), customerCode ou email do cliente.',
  });

const purchaseSchema = z
  .object({
    externalPurchaseId: externalPurchaseIdSchema,
    customer: customerIdentifierSchema,
    purchaseAmountCents: moneyCentsSchema,
    items: z
      .array(z.object({ sku: z.string().trim().min(1).max(64), quantity: z.number().int().min(1).max(1000) }).strict())
      .max(200)
      .optional(),
    occurredAt: z.string().datetime({ offset: true }).optional(),
  })
  .strict();

const balanceLookupSchema = z.object({ customer: customerIdentifierSchema }).strict();

async function findCustomer(identifier: z.infer<typeof customerIdentifierSchema>) {
  const filter = identifier.document
    ? { documentHash: blindIndex(identifier.document) }
    : identifier.customerCode
      ? { customerCode: identifier.customerCode }
      : { email: identifier.email };

  const customer = await collections
    .users()
    .findOne({ ...filter, accountType: 'customer', deletedAt: { $exists: false } }, { projection: { _id: 1, customerCode: 1 } });
  if (!customer) throw notFound('Cliente Fideliz');
  return customer;
}

const integrationRateLimit = {
  rateLimit: {
    max: 600,
    timeWindow: '1 minute',
    keyGenerator: (request: FastifyRequest) => String(request.headers['x-fideliz-key-id'] ?? request.ip),
  },
};

export async function integrationRoutes(app: FastifyInstance): Promise<void> {
  app.get('/ping', { preHandler: requireIntegration('balances:read'), config: integrationRateLimit }, async (request) => {
    const { companyId } = getIntegrationContext(request);
    return { status: 'ok', companyId: companyId.toHexString(), serverTime: new Date().toISOString() };
  });

  app.post('/purchases', { preHandler: requireIntegration('purchases:write'), config: integrationRateLimit }, async (request) => {
    const { companyId, apiKeyId } = getIntegrationContext(request);
    const input = purchaseSchema.parse(request.body);
    const customer = await findCustomer(input.customer);

    const result = await earnStampsForPurchase({
      companyId,
      customerId: customer._id,
      purchase: { purchaseAmountCents: input.purchaseAmountCents, items: input.items },
      source: 'integration',
      idempotencyKey: `purchase:${input.externalPurchaseId}`,
      externalPurchaseId: input.externalPurchaseId,
      apiKeyId,
    });
    return { customerCode: customer.customerCode, ...result };
  });

  app.post(
    '/purchases/:externalPurchaseId/reversal',
    { preHandler: requireIntegration('purchases:write'), config: integrationRateLimit },
    async (request) => {
      const { companyId, apiKeyId } = getIntegrationContext(request);
      const { externalPurchaseId } = z.object({ externalPurchaseId: externalPurchaseIdSchema }).parse(request.params);
      return { externalPurchaseId, programs: await reversePurchase(companyId, externalPurchaseId, apiKeyId) };
    },
  );

  // POST (e não GET) para o CPF nunca aparecer em URL/log de proxy.
  app.post('/customers/balance', { preHandler: requireIntegration('balances:read'), config: integrationRateLimit }, async (request) => {
    const { companyId } = getIntegrationContext(request);
    const { customer: identifier } = balanceLookupSchema.parse(request.body);
    const customer = await findCustomer(identifier);
    return { customerCode: customer.customerCode, programs: await getCompanyBalances(companyId, customer._id) };
  });
}
