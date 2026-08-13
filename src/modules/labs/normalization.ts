import type {
  LabExtractedResultDraft,
  LabNormalizedValue,
} from './contracts.js';

type BiomarkerDefinition = {
  markerId: string;
  canonicalUnit: string;
  aliases: readonly string[];
};

const BIOMARKERS: readonly BiomarkerDefinition[] = [
  {
    markerId: 'alanine_aminotransferase',
    canonicalUnit: 'U/L',
    aliases: ['ALT', 'ALAT', 'GPT', 'АЛТ'],
  },
  {
    markerId: 'aspartate_aminotransferase',
    canonicalUnit: 'U/L',
    aliases: ['AST', 'ASAT', 'GOT', 'АСТ'],
  },
  {
    markerId: 'glucose',
    canonicalUnit: 'mmol/L',
    aliases: ['glucose', 'глюкоза'],
  },
  {
    markerId: 'hemoglobin_a1c',
    canonicalUnit: '%',
    aliases: ['HbA1c', 'A1c', 'гликированный гемоглобин'],
  },
  {
    markerId: 'testosterone_total',
    canonicalUnit: 'nmol/L',
    aliases: ['total testosterone', 'testosterone total', 'тестостерон общий'],
  },
  {
    markerId: 'estradiol',
    canonicalUnit: 'pmol/L',
    aliases: ['estradiol', 'oestradiol', 'эстрадиол'],
  },
  {
    markerId: 'sex_hormone_binding_globulin',
    canonicalUnit: 'nmol/L',
    aliases: ['SHBG', 'sex hormone binding globulin', 'ГСПГ'],
  },
  {
    markerId: 'thyroid_stimulating_hormone',
    canonicalUnit: 'mIU/L',
    aliases: ['TSH', 'thyroid stimulating hormone', 'ТТГ'],
  },
  {
    markerId: 'ferritin',
    canonicalUnit: 'ng/mL',
    aliases: ['ferritin', 'ферритин'],
  },
  {
    markerId: 'ldl_cholesterol',
    canonicalUnit: 'mmol/L',
    aliases: ['LDL', 'LDL-C', 'лпнп', 'холестерин лпнп'],
  },
  {
    markerId: 'hdl_cholesterol',
    canonicalUnit: 'mmol/L',
    aliases: ['HDL', 'HDL-C', 'лпвп', 'холестерин лпвп'],
  },
  {
    markerId: 'triglycerides',
    canonicalUnit: 'mmol/L',
    aliases: ['triglycerides', 'TG', 'триглицериды'],
  },
] as const;

const UNIT_ALIASES = new Map<string, string>([
  ['u/l', 'U/L'],
  ['iu/l', 'U/L'],
  ['ед/л', 'U/L'],
  ['ммоль/л', 'mmol/L'],
  ['mmol/l', 'mmol/L'],
  ['нмоль/л', 'nmol/L'],
  ['nmol/l', 'nmol/L'],
  ['пмоль/л', 'pmol/L'],
  ['pmol/l', 'pmol/L'],
  ['нг/мл', 'ng/mL'],
  ['ng/ml', 'ng/mL'],
  ['нг/дл', 'ng/dL'],
  ['ng/dl', 'ng/dL'],
  ['мме/л', 'mIU/L'],
  ['miu/l', 'mIU/L'],
  ['%', '%'],
]);

function normalizeLookupKey(value: string): string {
  return value
    .normalize('NFKC')
    .trim()
    .toLocaleLowerCase('en-US')
    .replace(/[._–—-]+/g, ' ')
    .replace(/\s+/g, ' ');
}

const BIOMARKER_BY_ALIAS = new Map<string, BiomarkerDefinition>();
for (const biomarker of BIOMARKERS) {
  for (const alias of biomarker.aliases) {
    BIOMARKER_BY_ALIAS.set(normalizeLookupKey(alias), biomarker);
  }
}

export function resolveBiomarkerDefinition(
  sourceLabel: string,
): BiomarkerDefinition | null {
  return BIOMARKER_BY_ALIAS.get(normalizeLookupKey(sourceLabel)) ?? null;
}

export function normalizeLabUnit(sourceUnit: string): string | null {
  return (
    UNIT_ALIASES.get(normalizeLookupKey(sourceUnit).replace(/\s/g, '')) ?? null
  );
}

export function normalizeExtractedLabResult(
  extraction: LabExtractedResultDraft,
): LabNormalizedValue | null {
  const biomarker = resolveBiomarkerDefinition(extraction.sourceLabel);
  const normalizedUnit = normalizeLabUnit(extraction.sourceUnit);
  if (
    !biomarker ||
    !normalizedUnit ||
    normalizedUnit !== biomarker.canonicalUnit
  ) {
    return null;
  }

  if (!Number.isFinite(extraction.sourceValue)) return null;

  return {
    markerId: biomarker.markerId,
    value: extraction.sourceValue,
    unit: normalizedUnit,
  };
}
