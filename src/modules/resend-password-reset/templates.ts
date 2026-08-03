export const PASSWORD_RESET_TEMPLATE_MAX_SUBJECT_LENGTH = 180;
export const PASSWORD_RESET_TEMPLATE_MAX_TEXT_LENGTH = 8_000;
export const PASSWORD_RESET_TEMPLATE_MAX_HTML_LENGTH = 16_000;

export type PasswordResetTemplateInput = {
  resetUrl: string;
  expiresAt: Date;
};

export type PasswordResetTemplate = {
  subject: string;
  text: string;
  html: string;
};

const escapeHtml = (value: string): string =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

const assertBoundedTemplate = (template: PasswordResetTemplate): void => {
  if (
    !template.subject ||
    template.subject.length > PASSWORD_RESET_TEMPLATE_MAX_SUBJECT_LENGTH ||
    !template.text ||
    template.text.length > PASSWORD_RESET_TEMPLATE_MAX_TEXT_LENGTH ||
    !template.html ||
    template.html.length > PASSWORD_RESET_TEMPLATE_MAX_HTML_LENGTH
  ) {
    throw new Error('Password reset template construction failed');
  }
};

export const buildBilingualPasswordResetTemplate = (
  input: PasswordResetTemplateInput,
): PasswordResetTemplate => {
  if (
    !(input.expiresAt instanceof Date) ||
    Number.isNaN(input.expiresAt.getTime())
  ) {
    throw new Error('Password reset template construction failed');
  }

  let resetUrl: URL;
  try {
    resetUrl = new URL(input.resetUrl);
  } catch {
    throw new Error('Password reset template construction failed');
  }
  if (resetUrl.protocol !== 'https:') {
    throw new Error('Password reset template construction failed');
  }

  const expiresAt = input.expiresAt.toISOString();
  const subject =
    'Reset your Smart Fitness password / Сброс пароля Smart Fitness';
  const text = [
    'Smart Fitness password reset',
    '',
    'A password reset was requested for your account.',
    `Open this secure link: ${resetUrl.href}`,
    `The link expires at ${expiresAt}.`,
    'If you did not request this, ignore this email. Your password will not change.',
    '',
    'Сброс пароля Smart Fitness',
    '',
    'Для вашей учётной записи был запрошен сброс пароля.',
    `Откройте защищённую ссылку: ${resetUrl.href}`,
    `Ссылка действует до ${expiresAt}.`,
    'Если вы не запрашивали сброс, проигнорируйте это письмо. Пароль не изменится.',
  ].join('\n');
  const safeUrl = escapeHtml(resetUrl.href);
  const safeExpiresAt = escapeHtml(expiresAt);
  const html = [
    '<!doctype html>',
    '<html lang="en">',
    '<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>',
    '<body>',
    '<main>',
    '<section lang="en">',
    '<h1>Smart Fitness password reset</h1>',
    '<p>A password reset was requested for your account.</p>',
    `<p><a href="${safeUrl}">Reset password</a></p>`,
    `<p>The link expires at ${safeExpiresAt}.</p>`,
    '<p>If you did not request this, ignore this email. Your password will not change.</p>',
    '</section>',
    '<hr>',
    '<section lang="ru">',
    '<h1>Сброс пароля Smart Fitness</h1>',
    '<p>Для вашей учётной записи был запрошен сброс пароля.</p>',
    `<p><a href="${safeUrl}">Сбросить пароль</a></p>`,
    `<p>Ссылка действует до ${safeExpiresAt}.</p>`,
    '<p>Если вы не запрашивали сброс, проигнорируйте это письмо. Пароль не изменится.</p>',
    '</section>',
    '</main>',
    '</body>',
    '</html>',
  ].join('');

  const template = { subject, text, html };
  assertBoundedTemplate(template);
  return template;
};
