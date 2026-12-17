import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { getBusinessContext, requireBusiness } from '../../shared/http/authGuard.js';
import { objectIdSchema, paginationSchema } from '../../shared/validation/commonSchemas.js';
import { campaignInputSchema, createCampaign, listCampaigns, updateCampaign } from '../campaigns/campaignService.js';
import { createApiKey, createApiKeySchema, listApiKeys, revokeApiKey } from '../integrations/apiKeyService.js';
import { confirmRedemption } from '../loyalty/redemptionService.js';
import { createProgram, listPrograms, programInputSchema, updateProgram } from '../programs/programService.js';
import {
  addTeamMember,
  companyProfileSchema,
  configureWebhook,
  getCompanyProfile,
  getDashboard,
  giveStamps,
  giveStampsSchema,
  listCompanyCustomers,
  listTeam,
  removeWebhook,
  teamMemberSchema,
  testWebhook,
  updateCompanyProfile,
  webhookSchema,
} from './companyService.js';

const anyTeamMember = requireBusiness();
const managers = requireBusiness('owner', 'manager');
const ownerOnly = requireBusiness('owner');

export async function companyRoutes(app: FastifyInstance): Promise<void> {
  // ---------- Caixa (todos da equipe) ----------
  app.get('/me', { preHandler: anyTeamMember }, async (request) => ({
    company: await getCompanyProfile(getBusinessContext(request).companyId),
  }));

  app.post('/stamps', { preHandler: anyTeamMember, config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (request) =>
    giveStamps(getBusinessContext(request), giveStampsSchema.parse(request.body)),
  );

  app.post('/redemptions/confirm', { preHandler: anyTeamMember, config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (request) => {
    const { code } = z.object({ code: z.string().trim().length(6) }).strict().parse(request.body);
    return confirmRedemption(getBusinessContext(request), code);
  });

  // ---------- Gestão (dono e gerente) ----------
  app.patch('/me', { preHandler: managers }, async (request) => ({
    company: await updateCompanyProfile(getBusinessContext(request), companyProfileSchema.parse(request.body)),
  }));

  app.get('/dashboard', { preHandler: managers }, async (request) => getDashboard(getBusinessContext(request).companyId));

  app.get('/customers', { preHandler: managers }, async (request) => {
    const { page, pageSize } = paginationSchema.parse(request.query);
    return { page, pageSize, customers: await listCompanyCustomers(getBusinessContext(request).companyId, page, pageSize) };
  });

  app.get('/programs', { preHandler: managers }, async (request) => ({
    programs: await listPrograms(getBusinessContext(request).companyId),
  }));

  app.post('/programs', { preHandler: managers }, async (request, reply) =>
    reply.status(201).send({ program: await createProgram(getBusinessContext(request), programInputSchema.parse(request.body)) }),
  );

  app.put('/programs/:programId', { preHandler: managers }, async (request) => {
    const { programId } = z.object({ programId: objectIdSchema }).parse(request.params);
    return { program: await updateProgram(getBusinessContext(request), programId, programInputSchema.parse(request.body)) };
  });

  app.get('/campaigns', { preHandler: managers }, async (request) => ({
    campaigns: await listCampaigns(getBusinessContext(request).companyId),
  }));

  app.post('/campaigns', { preHandler: managers }, async (request, reply) =>
    reply.status(201).send({ campaign: await createCampaign(getBusinessContext(request), campaignInputSchema.parse(request.body)) }),
  );

  app.put('/campaigns/:campaignId', { preHandler: managers }, async (request) => {
    const { campaignId } = z.object({ campaignId: objectIdSchema }).parse(request.params);
    return { campaign: await updateCampaign(getBusinessContext(request), campaignId, campaignInputSchema.parse(request.body)) };
  });

  // ---------- Administração (só o dono) ----------
  app.get('/team', { preHandler: ownerOnly }, async (request) => ({ team: await listTeam(getBusinessContext(request).companyId) }));

  app.post('/team', { preHandler: ownerOnly }, async (request, reply) =>
    reply.status(201).send({ member: await addTeamMember(getBusinessContext(request), teamMemberSchema.parse(request.body)) }),
  );

  app.get('/api-keys', { preHandler: ownerOnly }, async (request) => ({
    apiKeys: await listApiKeys(getBusinessContext(request).companyId),
  }));

  app.post('/api-keys', { preHandler: ownerOnly }, async (request, reply) =>
    reply.status(201).send({ apiKey: await createApiKey(getBusinessContext(request), createApiKeySchema.parse(request.body)) }),
  );

  app.delete('/api-keys/:apiKeyId', { preHandler: ownerOnly }, async (request, reply) => {
    const { apiKeyId } = z.object({ apiKeyId: objectIdSchema }).parse(request.params);
    await revokeApiKey(getBusinessContext(request), apiKeyId);
    return reply.status(204).send();
  });

  app.put('/webhook', { preHandler: ownerOnly }, async (request) => {
    const { webhookUrl } = webhookSchema.parse(request.body);
    return configureWebhook(getBusinessContext(request), webhookUrl);
  });

  app.post('/webhook/test', { preHandler: ownerOnly, config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }, async (request) => ({
    delivered: await testWebhook(getBusinessContext(request)),
  }));

  app.delete('/webhook', { preHandler: ownerOnly }, async (request, reply) => {
    await removeWebhook(getBusinessContext(request));
    return reply.status(204).send();
  });
}
