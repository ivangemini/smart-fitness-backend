const ruDateTime = new Intl.DateTimeFormat('ru-RU', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

const ruDate = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

const labelMap: Record<string, string> = {
  all: 'Все',
  active: 'Активно',
  active_session: 'Активная сессия',
  approved: 'Одобрено',
  archived: 'В архиве',
  attention: 'Требует внимания',
  confirmed: 'Подтверждено',
  consumed: 'Использовано',
  created: 'Создано',
  draft: 'Черновик',
  enabled: 'Включено',
  expired: 'Истекло',
  expired_unused: 'Истекло и не использовано',
  failed: 'Сбой',
  food: 'Еда',
  has_coach: 'Есть Coach',
  has_learning: 'Есть обучение',
  has_labs: 'Есть Анализы',
  has_social: 'Есть Соцсеть',
  has_workouts: 'Есть тренировки',
  ios: 'iOS',
  android: 'Android',
  local: 'Локально',
  new: 'Новые',
  newest: 'Сначала новые',
  no_workouts: 'Нет тренировок',
  old: 'Старые',
  oldest: 'Сначала старые',
  other: 'Другое',
  pending: 'В ожидании',
  published: 'Опубликовано',
  queued: 'В очереди',
  received: 'Получено',
  rejected: 'Отклонено',
  retryable: 'Повторяемо',
  reviewing: 'На проверке',
  revoked: 'Отозвано',
  terminal: 'Завершено',
  unpublished: 'Не опубликовано',
  updated: 'Обновлено',
  web_admin: 'Веб-админка',
};

const environmentMap: Record<'Production' | 'Preview' | 'Local', string> = {
  Production: 'Продакшен',
  Preview: 'Превью',
  Local: 'Локально',
};

export const ruNumber = new Intl.NumberFormat('ru-RU');

export const formatDateTimeRu = (value: string | null | undefined): string => {
  if (!value) return '—';
  return ruDateTime.format(new Date(value));
};

export const formatUtcDayRu = (value: string): string =>
  ruDate.format(new Date(`${value}T00:00:00.000Z`));

export const labelForCountKeyRu = (key: string): string => {
  const exact = labelMap[key];
  if (exact) return exact;
  const normalized = key.replace(/_/g, ' ').trim();
  return normalized
    ? normalized.charAt(0).toUpperCase() + normalized.slice(1)
    : key;
};

export const environmentLabelRu = (
  environment: 'Production' | 'Preview' | 'Local',
) => environmentMap[environment];

export const statusLabelRu = (status: string): string => {
  const exact = labelMap[status];
  if (exact) return exact;
  return status;
};
