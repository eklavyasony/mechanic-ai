import {
  CheckCircle2,
  Clock,
  CircleDot,
  Package,
  Bike,
  Car,
  Gauge,
} from 'lucide-react';
import type { JobStatus, Likelihood, VehicleType } from '../types/workshop';

interface StatusBadgeProps {
  status: JobStatus;
}

export function StatusBadge({ status }: StatusBadgeProps) {
  if (status === 'Completed') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-300 border border-emerald-500/30 whitespace-nowrap shrink-0">
        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
        Completed
      </span>
    );
  }
  if (status === 'In Progress') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-300 border border-amber-500/30 whitespace-nowrap shrink-0">
        <Clock className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
        In Progress
      </span>
    );
  }
  if (status === 'Waiting for Parts') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md bg-sky-500/15 px-2.5 py-1 text-xs font-semibold text-sky-300 border border-sky-500/30 whitespace-nowrap shrink-0">
        <Package className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
        Waiting for Parts
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md bg-zinc-500/20 px-2.5 py-1 text-xs font-semibold text-zinc-200 border border-zinc-500/35 whitespace-nowrap shrink-0">
      <CircleDot className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
      New
    </span>
  );
}

interface LikelihoodLabelProps {
  likelihood: Likelihood;
}

export function LikelihoodLabel({ likelihood }: LikelihoodLabelProps) {
  if (likelihood === 'High') {
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-orange-500/20 px-2.5 py-1 text-xs font-semibold text-orange-300 border border-orange-500/35 whitespace-nowrap shrink-0">
        High likelihood · Unconfirmed
      </span>
    );
  }
  if (likelihood === 'Medium') {
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-200 border border-amber-500/30 whitespace-nowrap shrink-0">
        Medium likelihood · Unconfirmed
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-zinc-500/20 px-2.5 py-1 text-xs font-semibold text-zinc-300 border border-zinc-500/35 whitespace-nowrap shrink-0">
      Low likelihood · Unconfirmed
    </span>
  );
}

export function VehicleTypeIcon({
  type,
  className = 'w-4 h-4',
}: {
  type: VehicleType;
  className?: string;
}) {
  if (type === 'Car') return <Car className={className} aria-hidden="true" />;
  if (type === 'Scooter') return <Gauge className={className} aria-hidden="true" />;
  return <Bike className={className} aria-hidden="true" />;
}
