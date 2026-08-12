import { createHash } from 'node:crypto';

import type {
  ModerationReasonCode,
  TextModerationSurface,
} from './contracts.js';

const SURFACE_LIMITS: Record<TextModerationSurface, number> = {
  workout_caption: 1000,
  workout_comment: 500,
  story_caption: 1000,
  story_overlay_text: 280,
  story_reply: 1000,
  profile_username: 30,
  profile_display_name: 80,
  profile_bio: 280,
  media_ocr: 5000,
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

const LINK_PATTERN = /(?:https?:\/\/|www\.)[^\s]+/giu;
const REPEATED_TOKEN_PATTERN = /\b([\p{L}\p{N}_]{2,})\b(?:\s+\1\b){4,}/iu;
const SPAM_PHRASE_PATTERN =
  /\b(?:guaranteed profit|double your money|send crypto|free followers|click every link|заработок без риска|удвой деньги|пришли крипт|бесплатные подписчики)\b/iu;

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

const isHiddenOrControlCodePoint = (codePoint: number): boolean =>
  (codePoint >= 0 && codePoint <= 8) ||
  codePoint === 11 ||
  codePoint === 12 ||
  (codePoint >= 14 && codePoint <= 31) ||
  (codePoint >= 127 && codePoint <= 159) ||
  (codePoint >= 0x200b && codePoint <= 0x200f) ||
  (codePoint >= 0x202a && codePoint <= 0x202e) ||
  (codePoint >= 0x2060 && codePoint <= 0x206f) ||
  codePoint === 0xfeff;

const replaceHiddenAndControlCharacters = (value: string): string =>
  [...value]
    .map((character) => {
      const codePoint = character.codePointAt(0);
      return codePoint !== undefined && isHiddenOrControlCodePoint(codePoint)
        ? ' '
        : character;
    })
    .join('');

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

const dedupeSignals = (
  signals: PreprocessingSignal[],
): PreprocessingSignal[] => {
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
    replaceHiddenAndControlCharacters(value.normalize('NFKC')),
  );
  if (normalizedText.length > SURFACE_LIMITS[surface]) {
    throw new RangeError(
      `Moderation input exceeds ${SURFACE_LIMITS[surface]} characters`,
    );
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
