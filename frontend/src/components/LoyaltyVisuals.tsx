import { getInitials } from '../utils/formatters';

interface StampGridProps {
  stampsBalance: number;
  stampsRequired: number;
  rewardPositions?: number[];
}

export function StampGrid({ stampsBalance, stampsRequired, rewardPositions = [] }: StampGridProps) {
  const rewardSet = new Set(rewardPositions);
  return (
    <div className="stamp-grid" role="img" aria-label={`${Math.min(stampsBalance, stampsRequired)} de ${stampsRequired} selos`}>
      {Array.from({ length: stampsRequired }, (_, index) => {
        const position = index + 1;
        const isFilled = position <= stampsBalance;
        const isReward = rewardSet.has(position);
        return (
          <span key={position} className={`stamp${isFilled ? ' stamp--filled' : ''}${!isFilled && isReward ? ' stamp--reward' : ''}`}>
            {isFilled ? '✓' : isReward ? '🎁' : position}
          </span>
        );
      })}
    </div>
  );
}

export function ProgressBar({ value, max }: { value: number; max: number }) {
  const percentage = max > 0 ? Math.min((value / max) * 100, 100) : 0;
  return (
    <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.min(value, max)}>
      <div className="progress__fill" style={{ width: `${percentage}%` }} />
    </div>
  );
}

/** A cor da empresa só é usada aqui, como identidade dela; o resto do app segue os tokens do Fideliz. */
export function CompanyAvatar({ name, brandColor }: { name: string; brandColor?: string }) {
  return (
    <span className="company-avatar" style={brandColor ? { background: brandColor } : undefined} aria-hidden="true">
      {getInitials(name)}
    </span>
  );
}
