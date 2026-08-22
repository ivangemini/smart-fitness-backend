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
  allow: 'Разрешено',
  allowed: 'Разрешено',
  applied: 'Применено',
  approved: 'Одобрено',
  archived: 'В архиве',
  attention: 'Требует внимания',
  blocked: 'Заблокировано',
  cancelled: 'Отменено',
  completed: 'Завершено',
  confirmed: 'Подтверждено',
  conflict: 'Конфликт',
  consumed: 'Использовано',
  created: 'Создано',
  delivered: 'Доставлено',
  dismissed: 'Отклонено',
  draft: 'Черновик',
  enabled: 'Включено',
  error: 'Ошибка',
  expired: 'Истекло',
  expired_unused: 'Истекло и не использовано',
  failed: 'Сбой',
  flagged: 'Отмечено',
  food: 'Продукт',
  has_coach: 'Есть Coach',
  has_learning: 'Есть обучение',
  has_labs: 'Есть анализы',
  has_social: 'Есть соцсеть',
  has_workouts: 'Есть тренировки',
  high: 'Высокая',
  in_progress: 'В процессе',
  ios: 'iOS',
  android: 'Android',
  local: 'Локально',
  low: 'Низкая',
  medium: 'Средняя',
  needs_input: 'Нужны данные',
  new: 'Новые',
  newest: 'Сначала новые',
  no_action: 'Без действия',
  no_workouts: 'Нет тренировок',
  old: 'Старые',
  oldest: 'Сначала старые',
  other: 'Другое',
  pending: 'В ожидании',
  processing: 'Обработка',
  published: 'Опубликовано',
  queued: 'В очереди',
  ready: 'Готово',
  received: 'Получено',
  rejected: 'Отклонено',
  resolved: 'Разрешено',
  retryable: 'Можно повторить',
  reviewing: 'На проверке',
  review_required: 'Требуется проверка',
  revoked: 'Отозвано',
  running: 'Выполняется',
  single_select: 'Один вариант',
  strong: 'Сильная',
  succeeded: 'Успешно',
  terminal: 'Завершено окончательно',
  tier_1: 'Tier-1',
  tier_2: 'Tier-2',
  tier_3: 'Tier-3',
  unavailable: 'Недоступно',
  understood: 'Понято',
  unread: 'Не прочитано',
  unpublished: 'Не опубликовано',
  updated: 'Обновлено',
  uploaded: 'Загружено',
  weak: 'Слабая',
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
