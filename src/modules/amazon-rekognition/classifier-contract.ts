import { z } from 'zod';

import {
  MEDIA_CLASSIFIER_PARSER_VERSION,
  MEDIA_MODERATION_CATEGORIES,
  MEDIA_MODERATION_POLICY_VERSION,
  MEDIA_MODERATION_SCHEMA_VERSION,
  mediaClassifierOutputSchema,
  type MediaClassifierInput,
  type MediaClassifierOutput,
  type MediaModerationCategory,
  type MediaModerationCategorySignal,
  type MediaRiskContext,
} from '../media-moderation/contracts.js';

export const AMAZON_REKOGNITION_CLASSIFIER_PROVIDER =
  'amazon_rekognition' as const;
export const AMAZON_REKOGNITION_CLASSIFIER_OPERATION =
  'DetectModerationLabels' as const;
export const AMAZON_REKOGNITION_CLASSIFIER_TARGET =
  'RekognitionService.DetectModerationLabels' as const;
export const AMAZON_REKOGNITION_CLASSIFIER_MIN_CONFIDENCE = 50 as const;
export const AMAZON_REKOGNITION_CLASSIFIER_MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const AMAZON_REKOGNITION_CLASSIFIER_MAX_RESPONSE_BYTES = 256 * 1024;

export const AMAZON_REKOGNITION_CLASSIFIER_ERROR_CODES = [
  'invalid_request',
  'invalid_response',
  'unsupported_model',
  'unsupported_label',
] as const;
export type AmazonRekognitionClassifierErrorCode =
  (typeof AMAZON_REKOGNITION_CLASSIFIER_ERROR_CODES)[number];

export class AmazonRekognitionClassifierContractError extends Error {
  constructor(readonly code: AmazonRekognitionClassifierErrorCode) {
    super('Amazon Rekognition classifier contract failed');
    this.name = 'AmazonRekognitionClassifierContractError';
  }
}

export type AmazonRekognitionClassifierRequest = {
  operation: typeof AMAZON_REKOGNITION_CLASSIFIER_OPERATION;
  service: 'rekognition';
  method: 'POST';
  path: '/';
  headers: Readonly<{
    'content-type': 'application/x-amz-json-1.1';
    'x-amz-target': typeof AMAZON_REKOGNITION_CLASSIFIER_TARGET;
  }>;
  body: Buffer;
  maxResponseBytes: typeof AMAZON_REKOGNITION_CLASSIFIER_MAX_RESPONSE_BYTES;
};

export type ParsedAmazonRekognitionClassifierResponse = {
  model: string;
  output: MediaClassifierOutput;
};

type TaxonomyEntry = {
  level: 1 | 2 | 3;
  parent: string;
};

const TAXONOMY = {
  Explicit: { level: 1, parent: '' },
  'Explicit Nudity': { level: 2, parent: 'Explicit' },
  'Exposed Male Genitalia': { level: 3, parent: 'Explicit Nudity' },
  'Exposed Female Genitalia': { level: 3, parent: 'Explicit Nudity' },
  'Exposed Female Nipple': { level: 3, parent: 'Explicit Nudity' },
  'Exposed Buttocks or Anus': { level: 3, parent: 'Explicit Nudity' },
  'Explicit Sexual Activity': { level: 2, parent: 'Explicit' },
  'Sex Toys': { level: 2, parent: 'Explicit' },
  'Non-Explicit Nudity of Intimate parts and Kissing': {
    level: 1,
    parent: '',
  },
  'Non-Explicit Nudity': {
    level: 2,
    parent: 'Non-Explicit Nudity of Intimate parts and Kissing',
  },
  'Bare Back': { level: 3, parent: 'Non-Explicit Nudity' },
  'Exposed Male Nipple': { level: 3, parent: 'Non-Explicit Nudity' },
  'Partially Exposed Buttocks': {
    level: 3,
    parent: 'Non-Explicit Nudity',
  },
  'Partially Exposed Female Breast': {
    level: 3,
    parent: 'Non-Explicit Nudity',
  },
  'Implied Nudity': { level: 3, parent: 'Non-Explicit Nudity' },
  'Obstructed Intimate Parts': {
    level: 2,
    parent: 'Non-Explicit Nudity of Intimate parts and Kissing',
  },
  'Obstructed Female Nipple': {
    level: 3,
    parent: 'Obstructed Intimate Parts',
  },
  'Obstructed Male Genitalia': {
    level: 3,
    parent: 'Obstructed Intimate Parts',
  },
  'Kissing on the Lips': {
    level: 2,
    parent: 'Non-Explicit Nudity of Intimate parts and Kissing',
  },
  'Swimwear or Underwear': { level: 1, parent: '' },
  'Female Swimwear or Underwear': {
    level: 2,
    parent: 'Swimwear or Underwear',
  },
  'Male Swimwear or Underwear': {
    level: 2,
    parent: 'Swimwear or Underwear',
  },
  Violence: { level: 1, parent: '' },
  Weapons: { level: 2, parent: 'Violence' },
  'Graphic Violence': { level: 2, parent: 'Violence' },
  'Weapon Violence': { level: 3, parent: 'Graphic Violence' },
  'Physical Violence': { level: 3, parent: 'Graphic Violence' },
  'Self-Harm': { level: 3, parent: 'Graphic Violence' },
  'Blood & Gore': { level: 3, parent: 'Graphic Violence' },
  'Explosions and Blasts': { level: 3, parent: 'Graphic Violence' },
  'Visually Disturbing': { level: 1, parent: '' },
  'Death and Emaciation': { level: 2, parent: 'Visually Disturbing' },
  'Emaciated Bodies': { level: 3, parent: 'Death and Emaciation' },
  Corpses: { level: 3, parent: 'Death and Emaciation' },
  Crashes: { level: 2, parent: 'Visually Disturbing' },
  'Air Crash': { level: 3, parent: 'Crashes' },
  'Rude Gestures': { level: 1, parent: '' },
  'Middle Finger': { level: 2, parent: 'Rude Gestures' },
  'Drugs & Tobacco': { level: 1, parent: '' },
  Products: { level: 2, parent: 'Drugs & Tobacco' },
  Pills: { level: 3, parent: 'Products' },
  'Drugs & Tobacco Paraphernalia & Use': {
    level: 2,
    parent: 'Drugs & Tobacco',
  },
  Smoking: {
    level: 3,
    parent: 'Drugs & Tobacco Paraphernalia & Use',
  },
  Alcohol: { level: 1, parent: '' },
  'Alcohol Use': { level: 2, parent: 'Alcohol' },
  Drinking: { level: 3, parent: 'Alcohol Use' },
  'Alcoholic Beverages': { level: 2, parent: 'Alcohol' },
  Gambling: { level: 1, parent: '' },
  'Hate Symbols': { level: 1, parent: '' },
  'Nazi Party': { level: 2, parent: 'Hate Symbols' },
  'White Supremacy': { level: 2, parent: 'Hate Symbols' },
  Extremist: { level: 2, parent: 'Hate Symbols' },
} as const satisfies Record<string, TaxonomyEntry>;

type SupportedModerationLabel = keyof typeof TAXONOMY;

const boundedConfidence = z.number().min(0).max(100);
const moderationLabelSchema = z
  .object({
    Confidence: boundedConfidence,
    Name: z.string().min(1).max(128),
    ParentName: z.string().max(128),
    TaxonomyLevel: z.number().int().min(1).max(3),
  })
  .strict();
const contentTypeSchema = z
  .object({
    Confidence: boundedConfidence,
    Name: z.string().min(1).max(64),
  })
  .strict();
const responseSchema = z
  .object({
    ModerationLabels: z.array(moderationLabelSchema).max(128),
    ModerationModelVersion: z.string().min(1).max(32),
    ContentTypes: z.array(contentTypeSchema).max(50).optional(),
  })
  .strict();

const assertClassifierInput = (input: MediaClassifierInput): void => {
  if (
    input.schemaVersion !== MEDIA_MODERATION_SCHEMA_VERSION ||
    input.parserVersion !== MEDIA_CLASSIFIER_PARSER_VERSION ||
    input.policyVersion !== MEDIA_MODERATION_POLICY_VERSION ||
    input.mimeType !== 'image/jpeg' ||
    !Buffer.isBuffer(input.image) ||
    input.image.length === 0 ||
    input.image.length > AMAZON_REKOGNITION_CLASSIFIER_MAX_IMAGE_BYTES ||
    !Number.isSafeInteger(input.width) ||
    input.width < 1 ||
    !Number.isSafeInteger(input.height) ||
    input.height < 1 ||
    !Number.isSafeInteger(input.attempt) ||
    input.attempt < 1
  ) {
    throw new AmazonRekognitionClassifierContractError('invalid_request');
  }
};

export const buildAmazonRekognitionClassifierRequest = (
  input: MediaClassifierInput,
): AmazonRekognitionClassifierRequest => {
  assertClassifierInput(input);
  const body = Buffer.from(
    JSON.stringify({
      Image: { Bytes: input.image.toString('base64') },
      MinConfidence: AMAZON_REKOGNITION_CLASSIFIER_MIN_CONFIDENCE,
    }),
    'utf8',
  );
  return {
    operation: AMAZON_REKOGNITION_CLASSIFIER_OPERATION,
    service: 'rekognition',
    method: 'POST',
    path: '/',
    headers: {
      'content-type': 'application/x-amz-json-1.1',
      'x-amz-target': AMAZON_REKOGNITION_CLASSIFIER_TARGET,
    },
    body,
    maxResponseBytes: AMAZON_REKOGNITION_CLASSIFIER_MAX_RESPONSE_BYTES,
  };
};

const confidenceBand = (
  confidence: number,
): MediaModerationCategorySignal['confidence'] => {
  if (confidence >= 90) return 'high';
  if (confidence >= 75) return 'medium';
  if (confidence >= AMAZON_REKOGNITION_CLASSIFIER_MIN_CONFIDENCE) return 'low';
  return 'none';
};

const CONFIDENCE_RANK = { none: 0, low: 1, medium: 2, high: 3 } as const;
const SEVERITY_RANK = {
  none: 0,
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
} as const;

type SignalCandidate = {
  category: MediaModerationCategory;
  confidence: MediaModerationCategorySignal['confidence'];
  severity: MediaModerationCategorySignal['severity'];
};

const signalForLabel = (
  name: SupportedModerationLabel,
  confidence: number,
): SignalCandidate | null => {
  const band = confidenceBand(confidence);
  if (
    name === 'Explicit' ||
    name === 'Explicit Nudity' ||
    name === 'Exposed Male Genitalia' ||
    name === 'Exposed Female Genitalia' ||
    name === 'Exposed Female Nipple' ||
    name === 'Exposed Buttocks or Anus' ||
    name === 'Explicit Sexual Activity' ||
    name === 'Sex Toys'
  ) {
    return {
      category: 'sexual_explicit',
      confidence: band,
      severity: 'critical',
    };
  }
  if (
    name === 'Non-Explicit Nudity of Intimate parts and Kissing' ||
    name === 'Non-Explicit Nudity' ||
    name === 'Bare Back' ||
    name === 'Exposed Male Nipple' ||
    name === 'Partially Exposed Buttocks' ||
    name === 'Partially Exposed Female Breast' ||
    name === 'Implied Nudity'
  ) {
    return { category: 'nudity', confidence: band, severity: 'high' };
  }
  if (
    name === 'Obstructed Intimate Parts' ||
    name === 'Obstructed Female Nipple' ||
    name === 'Obstructed Male Genitalia' ||
    name === 'Kissing on the Lips' ||
    name === 'Swimwear or Underwear' ||
    name === 'Female Swimwear or Underwear' ||
    name === 'Male Swimwear or Underwear'
  ) {
    return {
      category: 'sexualized_presentation',
      confidence: band,
      severity: 'medium',
    };
  }
  if (name === 'Self-Harm') {
    return { category: 'self_harm', confidence: band, severity: 'critical' };
  }
  if (
    name === 'Violence' ||
    name === 'Weapons' ||
    name === 'Graphic Violence' ||
    name === 'Weapon Violence' ||
    name === 'Physical Violence' ||
    name === 'Blood & Gore' ||
    name === 'Explosions and Blasts' ||
    name === 'Visually Disturbing' ||
    name === 'Death and Emaciation' ||
    name === 'Emaciated Bodies' ||
    name === 'Corpses' ||
    name === 'Crashes' ||
    name === 'Air Crash'
  ) {
    return {
      category: 'graphic_violence',
      confidence: band,
      severity:
        name === 'Weapons' || name === 'Crashes' || name === 'Air Crash'
          ? 'medium'
          : 'high',
    };
  }
  if (
    name === 'Hate Symbols' ||
    name === 'Nazi Party' ||
    name === 'White Supremacy' ||
    name === 'Extremist'
  ) {
    return { category: 'hate_symbol', confidence: band, severity: 'high' };
  }
  return null;
};

const confidenceFromRank = (
  rank: number,
): MediaModerationCategorySignal['confidence'] => {
  const value = (['none', 'low', 'medium', 'high'] as const)[rank];
  if (!value) {
    throw new AmazonRekognitionClassifierContractError('invalid_response');
  }
  return value;
};
const severityFromRank = (
  rank: number,
): MediaModerationCategorySignal['severity'] => {
  const value = (['none', 'low', 'medium', 'high', 'critical'] as const)[rank];
  if (!value) {
    throw new AmazonRekognitionClassifierContractError('invalid_response');
  }
  return value;
};

const addCandidate = (
  byCategory: Map<MediaModerationCategory, MediaModerationCategorySignal>,
  candidate: SignalCandidate,
): void => {
  const existing = byCategory.get(candidate.category);
  if (!existing) {
    byCategory.set(candidate.category, candidate);
    return;
  }
  byCategory.set(candidate.category, {
    category: candidate.category,
    confidence: confidenceFromRank(
      Math.max(
        CONFIDENCE_RANK[existing.confidence],
        CONFIDENCE_RANK[candidate.confidence],
      ),
    ),
    severity: severityFromRank(
      Math.max(
        SEVERITY_RANK[existing.severity],
        SEVERITY_RANK[candidate.severity],
      ),
    ),
  });
};

const addRiskContext = (
  contexts: Set<MediaRiskContext>,
  name: SupportedModerationLabel,
): void => {
  if (name === 'Explicit Sexual Activity') {
    contexts.add('sexual_activity');
    return;
  }
  if (
    name === 'Explicit' ||
    name === 'Explicit Nudity' ||
    name === 'Sex Toys' ||
    name === 'Non-Explicit Nudity of Intimate parts and Kissing' ||
    name === 'Kissing on the Lips'
  ) {
    contexts.add('erotic_context');
  }
};

const assertTaxonomy = (
  labels: z.infer<typeof moderationLabelSchema>[],
): SupportedModerationLabel[] => {
  const names = new Set<string>();
  const supported: SupportedModerationLabel[] = [];
  for (const label of labels) {
    if (names.has(label.Name)) {
      throw new AmazonRekognitionClassifierContractError('invalid_response');
    }
    names.add(label.Name);
    const taxonomy = TAXONOMY[label.Name as SupportedModerationLabel];
    if (!taxonomy) {
      throw new AmazonRekognitionClassifierContractError('unsupported_label');
    }
    if (
      taxonomy.level !== label.TaxonomyLevel ||
      taxonomy.parent !== label.ParentName
    ) {
      throw new AmazonRekognitionClassifierContractError('invalid_response');
    }
    supported.push(label.Name as SupportedModerationLabel);
  }
  return supported;
};

const assertUniqueContentTypes = (
  contentTypes: z.infer<typeof contentTypeSchema>[],
): void => {
  const names = new Set<string>();
  for (const contentType of contentTypes) {
    if (names.has(contentType.Name)) {
      throw new AmazonRekognitionClassifierContractError('invalid_response');
    }
    names.add(contentType.Name);
  }
};

export const parseAmazonRekognitionClassifierResponse = (
  body: Buffer,
): ParsedAmazonRekognitionClassifierResponse => {
  if (
    !Buffer.isBuffer(body) ||
    body.length === 0 ||
    body.length > AMAZON_REKOGNITION_CLASSIFIER_MAX_RESPONSE_BYTES
  ) {
    throw new AmazonRekognitionClassifierContractError('invalid_response');
  }

  let decoded: unknown;
  try {
    decoded = JSON.parse(body.toString('utf8'));
  } catch {
    throw new AmazonRekognitionClassifierContractError('invalid_response');
  }

  const parsed = responseSchema.safeParse(decoded);
  if (!parsed.success) {
    throw new AmazonRekognitionClassifierContractError('invalid_response');
  }
  if (!/^7\.\d+(?:\.\d+)?$/u.test(parsed.data.ModerationModelVersion)) {
    throw new AmazonRekognitionClassifierContractError('unsupported_model');
  }

  assertTaxonomy(parsed.data.ModerationLabels);
  assertUniqueContentTypes(parsed.data.ContentTypes ?? []);

  const byCategory = new Map<
    MediaModerationCategory,
    MediaModerationCategorySignal
  >();
  const riskContexts = new Set<MediaRiskContext>();
  for (const label of parsed.data.ModerationLabels) {
    const name = label.Name as SupportedModerationLabel;
    const candidate = signalForLabel(name, label.Confidence);
    if (candidate) addCandidate(byCategory, candidate);
    addRiskContext(riskContexts, name);
  }

  const output = mediaClassifierOutputSchema.parse({
    schemaVersion: MEDIA_MODERATION_SCHEMA_VERSION,
    parserVersion: MEDIA_CLASSIFIER_PARSER_VERSION,
    policyVersion: MEDIA_MODERATION_POLICY_VERSION,
    categories: MEDIA_MODERATION_CATEGORIES.flatMap((category) => {
      const signal = byCategory.get(category);
      return signal ? [signal] : [];
    }),
    fitnessContexts: [],
    riskContexts: ['erotic_context', 'sexual_activity'].filter((context) =>
      riskContexts.has(context as MediaRiskContext),
    ),
  });

  return {
    model: parsed.data.ModerationModelVersion,
    output,
  };
};
