import type {
  LabReferenceInterval,
  LabResultSemanticState,
} from './contracts.js';

export type LabDeviationPolicy = {
  borderlineMax?: {
    absolute?: number;
    ratio?: number;
  };
  significantMin?: {
    absolute?: number;
    ratio?: number;
  };
};

type ClassifyLabResultInput = {
  value: number;
  interval?: LabReferenceInterval;
  policy?: LabDeviationPolicy;
};

type DistanceFromRange = {
  distance: number;
  boundaryMagnitude: number;
};

function resolveDistanceFromRange(
  value: number,
  interval: LabReferenceInterval,
): DistanceFromRange | null {
  if (interval.low !== undefined && value < interval.low) {
    return {
      distance: interval.low - value,
      boundaryMagnitude: Math.abs(interval.low),
    };
  }

  if (interval.high !== undefined && value > interval.high) {
    return {
      distance: value - interval.high,
      boundaryMagnitude: Math.abs(interval.high),
    };
  }

  return null;
}

function resolveThreshold(
  boundaryMagnitude: number,
  threshold: { absolute?: number; ratio?: number } | undefined,
): number | null {
  if (!threshold) return null;

  const candidates: number[] = [];
  if (threshold.absolute !== undefined && threshold.absolute >= 0) {
    candidates.push(threshold.absolute);
  }
  if (
    threshold.ratio !== undefined &&
    threshold.ratio >= 0 &&
    boundaryMagnitude > 0
  ) {
    candidates.push(boundaryMagnitude * threshold.ratio);
  }

  if (candidates.length === 0) return null;
  return Math.min(...candidates);
}

export function classifyLabResult({
  value,
  interval,
  policy,
}: ClassifyLabResultInput): LabResultSemanticState {
  if (!Number.isFinite(value) || !interval) return 'unknown';

  const hasLowerBound =
    interval.low !== undefined && Number.isFinite(interval.low);
  const hasUpperBound =
    interval.high !== undefined && Number.isFinite(interval.high);
  if (!hasLowerBound && !hasUpperBound) return 'unknown';

  const deviation = resolveDistanceFromRange(value, interval);
  if (!deviation) return 'in_range';

  const significantMin = resolveThreshold(
    deviation.boundaryMagnitude,
    policy?.significantMin,
  );
  if (significantMin !== null && deviation.distance >= significantMin) {
    return 'significantly_out_of_range';
  }

  const borderlineMax = resolveThreshold(
    deviation.boundaryMagnitude,
    policy?.borderlineMax,
  );
  if (borderlineMax !== null && deviation.distance <= borderlineMax) {
    return 'borderline';
  }

  return 'out_of_range';
}
