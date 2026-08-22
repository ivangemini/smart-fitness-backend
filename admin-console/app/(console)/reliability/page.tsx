'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';

import type {
  AdminAiOperations,
  AdminDashboard,
  AdminDeliverySyncOperations,
  AdminKnowledgeOperations,
  AdminLabsOperations,
  AdminPrivacyOperations,
  AdminSocialOperations,
} from '@/lib/admin-types';

const number = new Intl.NumberFormat('ru-RU');

type ReliabilitySnapshot = {
  dashboard: AdminDashboard;
  ai: AdminAiOperations;
  labs: AdminLabsOperations;
  knowledge: AdminKnowledgeOperations;
  social: AdminSocialOperations;
  delivery: AdminDeliverySyncOperations;
  privacy: AdminPrivacyOperations;
};

type ReliabilityRow = {
  key: string;
  label: string;
  href: string;
  volume: number;
  exceptions: number;
  latestAt: string | null;
  detail: string;
};

const countFor = (
  items: readonly { key: string; count: number }[],
  key: string,
): number => items.find((item) => item.key === key)?.count ?? 0;

const sumCounts = (items: readonly { count: number }[]): number =>
  items.reduce((sum, item) => sum + item.count, 0);

const latestTimestamp = (...values: Array<string | null>): string | null => {
  const timestamps = values
    .filter((value): value is string => Boolean(value))
    .map((value) => Date.parse(value))
    .filter((value) => Number.isFinite(value));

  return timestamps.length > 0
    ? new Date(Math.max(...timestamps)).toISOString()
    : null;
};

const formatDate = (value: string | null): string =>
  value ? new Date(value).toLocaleString('ru-RU') : 'Нет записей';

export default function ReliabilityPage() {
  const router = useRouter();
  const [data, setData] = useState<ReliabilitySnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const get = useCallback(
    async <T,>(path: string): Promise<T> => {
      const response = await fetch(path, { cache: 'no-store' });
      if (response.status === 401 || response.status === 403) {
        router.replace('/login');
        throw new Error('admin authorization required');
      }
      if (!response.ok) throw new Error(`request failed: ${path}`);
      return (await response.json()) as T;
    },
    [router],
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      // Keep protected reads serialized so an expired access cookie cannot make
      // several requests race the single-use refresh-token rotation.
      const dashboard = await get<AdminDashboard>('/api/admin/dashboard');
      const ai = await get<AdminAiOperations>('/api/admin/ai');
      const labs = await get<AdminLabsOperations>('/api/admin/labs');
      const knowledge = await get<AdminKnowledgeOperations>(
        '/api/admin/knowledge',
      );
      const social = await get<AdminSocialOperations>('/api/admin/social');
      const delivery = await get<AdminDeliverySyncOperations>(
        '/api/admin/delivery-sync',
      );
      const privacy = await get<AdminPrivacyOperations>('/api/admin/privacy');
      setData({ dashboard, ai, labs, knowledge, social, delivery, privacy });
    } catch (loadError) {
      if (
        loadError instanceof Error &&
        loadError.message === 'admin authorization required'
      ) {
        return;
      }
      setError('Не удалось загрузить телеметрию надёжности.');
    } finally {
      setLoading(false);
    }
  }, [get]);

  useEffect(() => {
    void load();
  }, [load]);

  const matrix = useMemo(() => {
    if (!data) return null;

    const coachExceptions =
      countFor(data.ai.statusCounts, 'failed') +
      countFor(data.ai.agents.statusCountsLast7Days, 'failed');

    const labsExceptions =
      countFor(data.labs.documentStatusCounts, 'failed') +
      countFor(data.labs.processingJobStatusCounts, 'failed') +
      countFor(data.labs.interpretation.statusCountsLast7Days, 'failed');

    const knowledgeExceptions =
      data.knowledge.versions.tier3PublishedWithoutHumanReview;

    const openReports =
      countFor(data.social.reports.statusCounts, 'received') +
      countFor(data.social.reports.statusCounts, 'reviewing');
    const socialExceptions =
      openReports +
      sumCounts(data.social.automatedModeration.failureCodeCounts) +
      data.social.governance.assets.failed +
      data.social.governance.assets.staleProcessingLeases +
      data.social.governance.appeals.pending +
      data.social.governance.cleanup.dueNow +
      data.social.governance.cleanup.staleClaims;

    const deliveryExceptions =
      data.delivery.pushOutbox.dueNow +
      data.delivery.pushOutbox.staleClaims +
      sumCounts(data.delivery.pushOutbox.failureCodeCountsLast7Days) +
      data.delivery.syncOperations.withErrorLast7Days +
      data.delivery.conflicts.unresolved;

    const privacyExceptions =
      data.privacy.cleanup.overdue +
      sumCounts(data.privacy.exportArtifacts.failureCodeCounts) +
      sumCounts(data.privacy.deletionReceipts.blockerCodeCounts);

    const securityExceptions =
      data.dashboard.security.sessions.expiredUnrevoked +
      data.dashboard.security.devices.stale30Days +
      data.dashboard.security.passwordResets.expiredUnused;

    const rows: ReliabilityRow[] = [
      {
        key: 'coach',
        label: 'Coach',
        href: '/ai',
        volume: data.ai.totalRunsLast7Days + data.ai.agents.totalRunsLast7Days,
        exceptions: coachExceptions,
        latestAt: latestTimestamp(
          data.ai.latestRunAt,
          data.ai.agents.latestRunAt,
        ),
        detail: 'Запуски Coach и агентов · только завершённые записи со сбоем',
      },
      {
        key: 'labs',
        label: 'Анализы',
        href: '/labs',
        volume:
          data.labs.documentsLast7Days +
          data.labs.interpretation.totalRunsLast7Days,
        exceptions: labsExceptions,
        latestAt: latestTimestamp(
          data.labs.latestDocumentAt,
          data.labs.interpretation.latestRunAt,
        ),
        detail: 'Документы и интерпретации · записи со сбоем конвейера',
      },
      {
        key: 'knowledge',
        label: 'Знания',
        href: '/knowledge',
        volume:
          data.knowledge.learning.readsLast7Days +
          data.knowledge.learning.understoodLast7Days,
        exceptions: knowledgeExceptions,
        latestAt: latestTimestamp(
          data.knowledge.learning.latestActivityAt,
          data.knowledge.versions.latestCreatedAt,
        ),
        detail: 'Сигналы обучения · инвариант публикации Tier-3',
      },
      {
        key: 'social',
        label: 'Соцсеть',
        href: '/social',
        volume:
          data.social.reports.last7Days +
          data.social.automatedModeration.totalRunsLast7Days +
          data.social.governance.assets.createdLast7Days,
        exceptions: socialExceptions,
        latestAt: data.social.reports.latestCreatedAt,
        detail:
          'Жалобы, модерация и медиа · ограниченные сигналы проверки и очереди',
      },
      {
        key: 'delivery',
        label: 'Доставка и Sync',
        href: '/delivery-sync',
        volume:
          data.delivery.pushOutbox.createdLast7Days +
          data.delivery.syncOperations.totalLast7Days +
          data.delivery.notifications.createdLast7Days,
        exceptions: deliveryExceptions,
        latestAt: data.delivery.notifications.latestCreatedAt,
        detail:
          'Push, sync и уведомления · сигналы очереди, конфликтов и ошибок',
      },
      {
        key: 'privacy',
        label: 'Приватность',
        href: '/privacy',
        volume:
          data.privacy.exportRequests.last7Days +
          data.privacy.deletionReceipts.createdLast7Days,
        exceptions: privacyExceptions,
        latestAt: latestTimestamp(
          data.privacy.exportRequests.latestCreatedAt,
          data.privacy.deletionReceipts.latestCreatedAt,
        ),
        detail: 'Экспорт и удаление · сигналы очистки, сбоев и блокировок',
      },
      {
        key: 'security',
        label: 'Безопасность',
        href: '/security',
        volume:
          data.dashboard.sessionsCreatedLast7Days +
          data.dashboard.security.passwordResets.createdLast7Days,
        exceptions: securityExceptions,
        latestAt: latestTimestamp(
          data.dashboard.security.passwordResets.latestCreatedAt,
          data.dashboard.generatedAt,
        ),
        detail: 'Сессии и сброс пароля · истёкшие и устаревшие записи',
      },
    ];

    return {
      rows,
      exceptionTotal: rows.reduce((sum, row) => sum + row.exceptions, 0),
      domainsWithExceptions: rows.filter((row) => row.exceptions > 0).length,
      observedVolume: rows.reduce((sum, row) => sum + row.volume, 0),
    };
  }, [data]);

  return (
    <>
      <header className="page-header">
        <div className="page-header-copy">
          <p className="eyebrow">Надёжность</p>
          <h1>Матрица runtime</h1>
          <p className="muted">
            Единый экран только для чтения: недавний операционный объём,
            ограниченные сигналы исключений и последняя зафиксированная
            активность по семи доменам backend.
          </p>
        </div>
        <div className="page-header-actions">
          <button
            className="secondary"
            disabled={loading}
            onClick={() => void load()}
            type="button"
          >
            {loading ? 'Обновление…' : 'Обновить'}
          </button>
        </div>
      </header>

      {error ? <p className="error">{error}</p> : null}
      {!data && !error ? (
        <div className="loading-stack" aria-label="Загрузка матрицы надёжности">
          <div className="grid">
            <div className="skeleton" />
            <div className="skeleton" />
            <div className="skeleton" />
            <div className="skeleton" />
          </div>
          <div className="skeleton" />
        </div>
      ) : null}

      {data && matrix ? (
        <>
          <section
            className="grid metric-section"
            aria-label="Сводка надёжности"
          >
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Наблюдаемый объём · 7 дней</span>
                <span className="card-icon">7</span>
              </div>
              <div className="card-value">
                {number.format(matrix.observedVolume)}
              </div>
              <div className="card-detail">
                Сумма операционных событий, представленных ниже
              </div>
            </article>
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Записи-исключения</span>
                <span
                  className={
                    matrix.exceptionTotal > 0
                      ? 'status-badge status-badge-warning'
                      : 'status-badge status-badge-live'
                  }
                >
                  {matrix.exceptionTotal > 0 ? 'Проверить' : 'В норме'}
                </span>
              </div>
              <div className="card-value">
                {number.format(matrix.exceptionTotal)}
              </div>
              <div className="card-detail">
                Ограниченные записи очередей, сбоев, устаревания и инвариантов
              </div>
            </article>
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Домены с исключениями</span>
                <span className="card-icon">D</span>
              </div>
              <div className="card-value">
                {matrix.domainsWithExceptions} / 7
              </div>
              <div className="card-detail">
                Это не оценка серьёзности или доступности
              </div>
            </article>
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Снимок сформирован</span>
                <span className="status-badge">Только чтение</span>
              </div>
              <div className="card-value compact-card-value">
                {new Date(data.dashboard.generatedAt).toLocaleTimeString(
                  'ru-RU',
                )}
              </div>
              <div className="card-detail">
                Исходные временные метки принадлежат своим доменам
              </div>
            </article>
          </section>

          <section className="panel users-panel">
            <div className="panel-header">
              <div>
                <p className="eyebrow">Междоменная телеметрия</p>
                <h2>Матрица надёжности</h2>
              </div>
              <span className="muted small">Объём за 7 дней, где доступно</span>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Домен</th>
                    <th scope="col">Объём</th>
                    <th scope="col">Исключения</th>
                    <th scope="col">Последний сигнал</th>
                    <th scope="col">Определение</th>
                    <th scope="col">Раздел</th>
                  </tr>
                </thead>
                <tbody>
                  {matrix.rows.map((row) => (
                    <tr key={row.key}>
                      <td>
                        <strong>{row.label}</strong>
                      </td>
                      <td>{number.format(row.volume)}</td>
                      <td>
                        <span
                          className={
                            row.exceptions > 0
                              ? 'status-badge status-badge-warning'
                              : 'status-badge status-badge-live'
                          }
                        >
                          {number.format(row.exceptions)}
                        </span>
                      </td>
                      <td>{formatDate(row.latestAt)}</td>
                      <td className="muted small">{row.detail}</td>
                      <td>
                        <Link className="quick-link" href={row.href}>
                          Открыть →
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="panel boundary-panel">
            <div>
              <p className="eyebrow">Граница интерпретации</p>
              <h2>Телеметрия, а не SLO и не оценка пользователя</h2>
            </div>
            <p className="muted">
              Эта матрица собирает уже существующие безопасные агрегаты админки.
              Нулевая активность может означать отсутствие событий и не
              доказывает сбой; количество исключений отражает объём очереди или
              нарушение инварианта, а не серьёзность. Здесь не показываются
              пользовательский контент, значения анализов, содержимое Coach,
              токены, данные провайдеров или поведенческие профили отдельных
              аккаунтов.
            </p>
          </section>
        </>
      ) : null}
    </>
  );
}
