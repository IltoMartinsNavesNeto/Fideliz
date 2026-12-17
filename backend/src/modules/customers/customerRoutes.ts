import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { collections } from '../../infra/database/collections.js';
import { getCustomerId, requireCustomer } from '../../shared/http/authGuard.js';
import { signQrToken } from '../../shared/security/tokenService.js';
import { objectIdSchema } from '../../shared/validation/commonSchemas.js';
import { listCampaignsForCustomer } from '../campaigns/campaignService.js';
import { discoverCompanies, getCustomerCardDetail, joinProgram, listCustomerCards } from '../loyalty/cardService.js';
import { requestRedemption } from '../loyalty/redemptionService.js';
import { listRecentNotifications, markAllNotificationsAsRead } from '../notifications/notificationService.js';
import {
  deleteCustomerAccount,
  exportCustomerData,
  updateAccountSchema,
  updateCustomerAccount,
} from './customerAccountService.js';

const cardParamsSchema = z.object({ cardId: objectIdSchema });

export async function customerRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', requireCustomer);

  app.get('/cards', async (request) => ({ cards: await listCustomerCards(getCustomerId(request)) }));

  app.get('/cards/:cardId', async (request) => {
    const { cardId } = cardParamsSchema.parse(request.params);
    return getCustomerCardDetail(getCustomerId(request), cardId);
  });

  app.post('/cards', async (request, reply) => {
    const { programId } = z.object({ programId: objectIdSchema }).strict().parse(request.body);
    return reply.status(201).send({ card: await joinProgram(getCustomerId(request), programId) });
  });

  app.get('/discover', async (request) => {
    const { search } = z.object({ search: z.string().trim().max(60).optional() }).parse(request.query);
    return { companies: await discoverCompanies(getCustomerId(request), search || undefined) };
  });

  app.post('/qr-token', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (request) => {
    const customerId = getCustomerId(request);
    const customer = await collections.users().findOne({ _id: customerId }, { projection: { customerCode: 1 } });
    return { ...(await signQrToken(customerId.toHexString())), customerCode: customer?.customerCode };
  });

  app.post('/redemptions', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (request, reply) => {
    const input = z.object({ cardId: objectIdSchema, rewardId: z.string().min(1).max(32) }).strict().parse(request.body);
    return reply.status(201).send({ redemption: await requestRedemption(getCustomerId(request), input.cardId, input.rewardId) });
  });

  app.get('/feed', async (request) => {
    const customerId = getCustomerId(request);
    const customer = await collections.users().findOne({ _id: customerId }, { projection: { marketingOptIn: 1 } });
    const [notifications, campaigns] = await Promise.all([
      listRecentNotifications(customerId),
      listCampaignsForCustomer(customerId, customer?.marketingOptIn ?? false),
    ]);
    return {
      notifications: notifications.map((notification) => ({
        notificationId: notification._id.toHexString(),
        notificationType: notification.notificationType,
        title: notification.title,
        message: notification.message,
        isRead: Boolean(notification.readAt),
        createdAt: notification.createdAt,
      })),
      campaigns,
    };
  });

  app.post('/notifications/read-all', async (request, reply) => {
    await markAllNotificationsAsRead(getCustomerId(request));
    return reply.status(204).send();
  });

  app.patch('/account', async (request) => ({
    user: await updateCustomerAccount(getCustomerId(request), updateAccountSchema.parse(request.body)),
  }));

  app.get('/account/export', { config: { rateLimit: { max: 5, timeWindow: '1 hour' } } }, async (request) =>
    exportCustomerData(getCustomerId(request)),
  );

  app.delete('/account', { config: { rateLimit: { max: 3, timeWindow: '1 hour' } } }, async (request, reply) => {
    await deleteCustomerAccount(getCustomerId(request));
    reply.clearCookie('fdz_refresh', { path: '/v1/auth' });
    return reply.status(204).send();
  });
}
