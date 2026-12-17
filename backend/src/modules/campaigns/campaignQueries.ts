import type { ObjectId } from 'mongodb';
import { collections, type CampaignDocument, type CampaignType } from '../../infra/database/collections.js';

export function findActiveCampaigns(
  companyIds: ObjectId | ObjectId[],
  campaignTypes: CampaignType[],
  now = new Date(),
): Promise<CampaignDocument[]> {
  const companyFilter = Array.isArray(companyIds) ? { $in: companyIds } : companyIds;
  return collections
    .campaigns()
    .find({
      companyId: companyFilter,
      status: 'active',
      campaignType: { $in: campaignTypes },
      startsAt: { $lte: now },
      $or: [{ endsAt: { $exists: false } }, { endsAt: { $gt: now } }],
    })
    .limit(100)
    .toArray();
}

export const appliesToProgram = (campaign: CampaignDocument, programId: ObjectId): boolean =>
  !campaign.programId || campaign.programId.equals(programId);
