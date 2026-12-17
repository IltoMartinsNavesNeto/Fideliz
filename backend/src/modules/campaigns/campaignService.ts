import { ObjectId } from 'mongodb';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { collections, type CampaignDocument } from '../../infra/database/collections.js';
import { badRequest, notFound } from '../../shared/errors/appError.js';
import type { BusinessContext } from '../../shared/http/authGuard.js';
import { objectIdSchema } from '../../shared/validation/commonSchemas.js';
import { recordAudit } from '../audit/auditLogger.js';
import { grantBonusStamps } from '../loyalty/stampService.js';
import { findActiveCampaigns } from './campaignQueries.js';

const campaignTypesWithBonus = new Set(['welcome', 'birthday', 'bonusStamps']);

export const campaignInputSchema = z
  .object({
    campaignType: z.enum(['welcome', 'birthday', 'doubleStamps', 'bonusStamps', 'marketing']),
    title: z.string().trim().min(2).max(60),
    message: z.string().trim().min(2).max(280),
    programId: objectIdSchema.optional(),
    bonusStamps: z.number().int().min(0).max(20).default(0),
    stampMultiplier: z.number().int().min(1).max(5).default(1),
    startsAt: z.string().datetime({ offset: true }).transform((value) => new Date(value)),
    endsAt: z.string().datetime({ offset: true }).transform((value) => new Date(value)).optional(),
    status: z.enum(['active', 'paused', 'ended']).default('active'),
  })
  .strict()
  .refine((campaign) => !campaignTypesWithBonus.has(campaign.campaignType) || campaign.bonusStamps >= 1, {
    message: 'Informe quantos selos de bônus o cliente ganha.',
    path: ['bonusStamps'],
  })
  .refine((campaign) => campaign.campaignType !== 'doubleStamps' || campaign.stampMultiplier >= 2, {
    message: 'O multiplicador precisa ser 2x ou mais.',
    path: ['stampMultiplier'],
  })
  .refine((campaign) => !campaign.endsAt || campaign.endsAt > campaign.startsAt, {
    message: 'A data de fim precisa ser depois do início.',
    path: ['endsAt'],
  });

export type CampaignInput = z.infer<typeof campaignInputSchema>;

const toCampaignView = (campaign: CampaignDocument) => ({
  campaignId: campaign._id.toHexString(),
  campaignType: campaign.campaignType,
  title: campaign.title,
  message: campaign.message,
  programId: campaign.programId?.toHexString(),
  bonusStamps: campaign.bonusStamps,
  stampMultiplier: campaign.stampMultiplier,
  startsAt: campaign.startsAt,
  endsAt: campaign.endsAt,
  status: campaign.status,
});

async function assertProgramBelongsToCompany(companyId: ObjectId, programId?: ObjectId): Promise<void> {
  if (!programId) return;
  const program = await collections.loyaltyPrograms().findOne({ _id: programId, companyId }, { projection: { _id: 1 } });
  if (!program) throw badRequest('invalidProgram', 'Programa não encontrado nesta empresa.');
}

export async function listCampaigns(companyId: ObjectId) {
  const campaigns = await collections.campaigns().find({ companyId }).sort({ startsAt: -1 }).limit(100).toArray();
  return campaigns.map(toCampaignView);
}

export async function createCampaign(context: BusinessContext, input: CampaignInput) {
  await assertProgramBelongsToCompany(context.companyId, input.programId);
  const now = new Date();
  const campaign: CampaignDocument = { _id: new ObjectId(), companyId: context.companyId, ...input, createdAt: now, updatedAt: now };
  await collections.campaigns().insertOne(campaign, { ignoreUndefined: true });
  recordAudit({ companyId: context.companyId, actorType: 'user', actorId: context.userId, action: 'campaign.created', targetId: campaign._id });
  return toCampaignView(campaign);
}

export async function updateCampaign(context: BusinessContext, campaignId: ObjectId, input: CampaignInput) {
  await assertProgramBelongsToCompany(context.companyId, input.programId);
  const updatedCampaign = await collections.campaigns().findOneAndUpdate(
    { _id: campaignId, companyId: context.companyId },
    { $set: { ...input, updatedAt: new Date() }, ...(input.programId ? {} : { $unset: { programId: '' } }) },
    { returnDocument: 'after', ignoreUndefined: true },
  );
  if (!updatedCampaign) throw notFound('Evento');
  return toCampaignView(updatedCampaign);
}

/** Feed do cliente: só campanhas das empresas em que ele tem cartão. */
export async function listCampaignsForCustomer(customerId: ObjectId, includeMarketing: boolean) {
  const companyIds = await collections.loyaltyCards().distinct('companyId', { customerId });
  if (companyIds.length === 0) return [];

  const campaignTypes: CampaignDocument['campaignType'][] = includeMarketing
    ? ['marketing', 'doubleStamps', 'bonusStamps']
    : ['doubleStamps', 'bonusStamps'];
  const campaigns = await findActiveCampaigns(companyIds, campaignTypes);
  const companies = await collections
    .companies()
    .find({ _id: { $in: campaigns.map((campaign) => campaign.companyId) } }, { projection: { name: 1 } })
    .toArray();
  const companyNames = new Map(companies.map((company) => [company._id.toHexString(), company.name]));

  return campaigns.map((campaign) => ({
    ...toCampaignView(campaign),
    companyName: companyNames.get(campaign.companyId.toHexString()) ?? '',
  }));
}

function getTodayInAppTimeZone(): { monthDay: string; year: string } {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: env.appTimeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date());
  const partValue = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return { monthDay: `${partValue('month')}-${partValue('day')}`, year: partValue('year') };
}

/** Roda pelo agendador; a chave de idempotência garante 1 bônus por cliente por ano. */
export async function runBirthdayCampaigns(): Promise<number> {
  const birthdayCampaigns = await collections
    .campaigns()
    .find({
      campaignType: 'birthday',
      status: 'active',
      startsAt: { $lte: new Date() },
      $or: [{ endsAt: { $exists: false } }, { endsAt: { $gt: new Date() } }],
    })
    .toArray();
  if (birthdayCampaigns.length === 0) return 0;

  const { monthDay, year } = getTodayInAppTimeZone();
  const birthdayCustomerIds = await collections
    .users()
    .distinct('_id', { accountType: 'customer', birthMonthDay: monthDay, deletedAt: { $exists: false } });
  if (birthdayCustomerIds.length === 0) return 0;

  let grantedCount = 0;
  for (const campaign of birthdayCampaigns) {
    const cards = await collections
      .loyaltyCards()
      .find({
        companyId: campaign.companyId,
        customerId: { $in: birthdayCustomerIds },
        ...(campaign.programId ? { programId: campaign.programId } : {}),
      })
      .toArray();

    for (const card of cards) {
      const granted = await grantBonusStamps({
        companyId: card.companyId,
        programId: card.programId,
        customerId: card.customerId,
        quantity: campaign.bonusStamps,
        campaignId: campaign._id,
        idempotencyKey: `birthday:${campaign._id.toHexString()}:${card._id.toHexString()}:${year}`,
        notificationType: 'birthday',
        notificationTitle: campaign.title,
        notificationMessage: campaign.message,
      });
      if (granted) grantedCount += 1;
    }
  }
  return grantedCount;
}
