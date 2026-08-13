import {
  classifyLabResult,
  type LabDeviationPolicy,
} from './classification.js';
import type {
  LabExtractedResultDraft,
  LabFieldConfidence,
  LabResultDraft,
} from './contracts.js';
import {
  normalizeExtractedLabResult,
  normalizeLabUnit,
} from './normalization.js';

export type LabReviewConfidencePolicy = {
  marker: number;
  value: number;
  unit: number;
  referenceInterval?: number;
};

export type LabReviewReason =
  | 'marker_confidence'
  | 'value_confidence'
  | 'unit_confidence'
  | 'reference_interval_confidence'
  | 'normalization_unresolved';

function isConfidence(value: number): boolean {
  return Number.isFinite(value) && value >= 0 && value <= 1;
}

export function isValidLabFieldConfidence(
  confidence: LabFieldConfidence,
): boolean {
  return (
    isConfidence(confidence.marker) &&
    isConfidence(confidence.value) &&
    isConfidence(confidence.unit) &&
    (confidence.referenceInterval === undefined ||
      isConfidence(confidence.referenceInterval))
  );
}

export function getLabResultReviewReasons(
  extraction: LabExtractedResultDraft,
  policy: LabReviewConfidencePolicy,
): LabReviewReason[] {
  const reasons: LabReviewReason[] = [];
  const { confidence } = extraction;

  if (!isConfidence(confidence.marker) || confidence.marker < policy.marker) {
    reasons.push('marker_confidence');
  }
  if (!isConfidence(confidence.value) || confidence.value < policy.value) {
    reasons.push('value_confidence');
  }
  if (!isConfidence(confidence.unit) || confidence.unit < policy.unit) {
    reasons.push('unit_confidence');
  }
  if (
    extraction.referenceInterval &&
    policy.referenceInterval !== undefined &&
    (confidence.referenceInterval === undefined ||
      !isConfidence(confidence.referenceInterval) ||
      confidence.referenceInterval < policy.referenceInterval)
  ) {
    reasons.push('reference_interval_confidence');
  }
  if (!normalizeExtractedLabResult(extraction)) {
    reasons.push('normalization_unresolved');
  }

  return reasons;
}

function canClassifySourceInterval(
  extraction: LabExtractedResultDraft,
): boolean {
  if (!extraction.referenceInterval) return false;

  const sourceUnit = normalizeLabUnit(extraction.sourceUnit);
  const intervalUnit = normalizeLabUnit(extraction.referenceInterval.unit);
  return sourceUnit !== null && sourceUnit === intervalUnit;
}

export function buildLabResultDraft(
  extraction: LabExtractedResultDraft,
  classificationPolicy?: LabDeviationPolicy,
): LabResultDraft {
  const referenceInterval = extraction.referenceInterval;
  const semanticState =
    referenceInterval && canClassifySourceInterval(extraction)
      ? classifyLabResult({
          value: extraction.sourceValue,
          interval: referenceInterval,
          ...(classificationPolicy === undefined
            ? {}
            : { policy: classificationPolicy }),
        })
      : 'unknown';

  return {
    extraction,
    normalized: normalizeExtractedLabResult(extraction),
    semanticState,
  };
}
