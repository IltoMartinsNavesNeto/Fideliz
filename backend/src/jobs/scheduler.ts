import type { FastifyBaseLogger } from 'fastify';
import { runBirthdayCampaigns } from '../modules/campaigns/campaignService.js';
import { expirePendingRedemptions } from '../modules/loyalty/redemptionService.js';
import { expireInactiveStamps } from './stampExpirationJob.js';

interface ScheduledJob {
  jobName: string;
  intervalMilliseconds: number;
  run: () => Promise<number>;
}

const scheduledJobs: ScheduledJob[] = [
  { jobName: 'expirePendingRedemptions', intervalMilliseconds: 5 * 60_000, run: expirePendingRedemptions },
  { jobName: 'birthdayCampaigns', intervalMilliseconds: 60 * 60_000, run: runBirthdayCampaigns },
  { jobName: 'expireInactiveStamps', intervalMilliseconds: 6 * 60 * 60_000, run: expireInactiveStamps },
];

/**
 * Agendador simples em processo. Todos os jobs são idempotentes, então rodar em mais de
 * uma instância não duplica selos. Em escala, mova para um worker dedicado.
 */
export function startScheduler(logger: FastifyBaseLogger): () => void {
  const runningJobs = new Set<string>();

  const executeJob = async (job: ScheduledJob) => {
    if (runningJobs.has(job.jobName)) return;
    runningJobs.add(job.jobName);
    try {
      const affectedItems = await job.run();
      if (affectedItems > 0) logger.info({ jobName: job.jobName, affectedItems }, 'jobCompleted');
    } catch (error) {
      logger.error({ err: error, jobName: job.jobName }, 'jobFailed');
    } finally {
      runningJobs.delete(job.jobName);
    }
  };

  const timers = scheduledJobs.map((job) => {
    void executeJob(job);
    return setInterval(() => void executeJob(job), job.intervalMilliseconds);
  });

  return () => timers.forEach((timer) => clearInterval(timer));
}
