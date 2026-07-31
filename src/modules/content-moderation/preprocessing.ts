import { createHash } from 'node:crypto';

import type {
  ModerationReasonCode,
  TextModerationSurface,
} from './contracts.js';

const SURFACE_LIMITS: Record<TextModerationSurface, number> = {
  workout_caption: 1000,
  workout_comment: 500,
  profile_username: 30,
  profile_display_name: 80,
  profile_bio: 280,
};

const RESERVED_USERNAME_TERMS = new Set([
  'admin',
  'administrator',
  'api',
  'auth',
  'help',
  'moderator',
  'official',
  'peptonio',
  'security',
  'smartfitness',
  'smart_fitness',
  'staff',
  'support',
  'system',
]);

const SAFE_CONFUSABLES: Record<string, string> = {
  а: 'a',
  е: 'e',
  о: 'o',
  р: 'p',
  с: 'c',
  у: 'y',
  х: 'x',
  к: 'k',
  м: 'm',
  т: 't',
  в: 'b',
  н: 'h',
};

const CONTROL_OR_HIDDEN_PATTERN = new RegExp(
  '[\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F\\u007F-\\u009F\\u200B-\\u200F\\u202A-\\u202E\\u2060-\\u206F\\uFEFF]',
  'g',
);
const LINK_PATTERN = /(?:https?:\/\/|www\.)[^\s]+/giu;
const REPEATED_TOKEN_PATTERN = /\b([\p{L}\p{N}_]{2,})\b(?:\s+\1\b){4,}/iu;
const SPAM_PHRASE_PATTERN = /\b(?:guaranteed profit|double your money|send crypto|free followers|click every link|заработок без риска|удвой деньги|пришли крипт|бесплатные подписчики)\b/iu;

export type PreprocessingSignal = {
  reasonCode: ModerationReasonCode;
  strength: 'review' | 'reject';
};

export type PreprocessedText = {
  normalizedText: string;
  analysisText: string;
  contentHash: string;
  linkCount: number;
  signals: PreprocessingSignal[];
};

const canonicalWhitespace = (value: string): string =>
  value.replace(/\s+/gu, ' ').trim();

const mapSafeConfusables = (value: string): string =>
  [...value.toLowerCase()]
    .map((character) => SAFE_CONFUSABLES[character] ?? character)
    .join('');

const collapseStretchedCharacters = (value: string): string =>
  value.replace(/([\p{L}\p{N}])\1{3,}/giu, '$1$1');

const hashText = (surface: TextModerationSurface, value: string): string =>
  createHash('sha256').update(`${surface}\u0000${value}`, 'utf8').digest('hex');

const dedupeSignals = (signals: PreprocessingSignal[]): PreprocessingSignal[] => {
  const byReason = new Map<ModerationReasonCode, PreprocessingSignal>();
  for (const signal of signals) {
    const existing = byReason.get(signal.reasonCode);
    if (!existing || signal.strength === 'reject') {
      byReason.set(signal.reasonCode, signal);
    }
  }
  return [...byReason.values()];
};

export const isProhibitedSocialUsername = (value: string): boolean => {
  const normalized = mapSafeConfusables(value.normalize('NFKC'))
    .replace(/[^a-z0-9_]/g, '')
    .toLowerCase();
  return RESERVED_USERNAME_TERMS.has(normalized);
};

export const preprocessModerationText = (
  surface: TextModerationSurface,
  value: string,
): PreprocessedText => {
  const normalizedText = canonicalWhitespace(
    value.normalize('NFKC').replace(CONTROL_OR_HIDDEN_PATTERN, ' '),
  );
  if (normalizedText.length > SURFACE_LIMITS[surface]) {
    throw new RangeError(`Moderation input exceeds ${SURFACE_LIMITS[surface]} characters`);
  }

  const analysisText = collapseStretchedCharacters(
    mapSafeConfusables(normalizedText),
  );
  const links = analysisText.match(LINK_PATTERN) ?? [];
  const signals: PreprocessingSignal[] = [];

  if (
    surface === 'profile_username' &&
    isProhibitedSocialUsername(analysisText)
  ) {
    signals.push({ reasonCode: 'prohibited_username', strength: 'reject' });
  }
  if (links.length >= 5) {
    signals.push({ reasonCode: 'excessive_links', strength: 'reject' });
  } else if (links.length >= 3) {
    signals.push({ reasonCode: 'excessive_links', strength: 'review' });
  }
  if (REPEATED_TOKEN_PATTERN.test(analysisText)) {
    signals.push({ reasonCode: 'excessive_repetition', strength: 'review' });
  }
  if (SPAM_PHRASE_PATTERN.test(analysisText)) {
    signals.push({ reasonCode: 'obvious_spam_pattern', strength: 'reject' });
  }

  return {
    normalizedText,
    analysisText,
    contentHash: hashText(surface, normalizedText),
    linkCount: links.length,
    signals: dedupeSignals(signals),
  };
};
