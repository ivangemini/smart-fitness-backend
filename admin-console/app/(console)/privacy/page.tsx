'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';

import { CountDistribution } from '@/components/count-distribution';
import type { AdminPrivacyOperations } from '@/lib/admin-types';

const number = new Intl.NumberFormat('ru-RU');

export default function PrivacyOperationsPage() {
  const router = useRouter();
  const [data, setData] = useState<AdminPrivacyOperations | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const response = await fetch('/api/admin/privacy', { cache: 'no-store' });
      if (response.status === 401 || response.status === 403) {
        router.replace('/login');
        return;
      }
      if (!response.ok) throw new Error('privacy operations request failed');
      setData((await response.json()) as AdminPrivacyOperations);
    } catch {
      setError('Не удалось загрузить данные по приватности.');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <>
      <header className="page-header">
        <div className="page-header-copy">
          <p className="eyebrow">Жизненный цикл аккаунта</p>
          <h1>Приватность</h1>
          <p className="muted">
            Сводное состояние экспорта данных, очистки доставленных артефактов и
            удаления аккаунтов. Идентификаторы, секреты и содержимое экспортов в
            консоль не попадают.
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
        <div
          className="loading-stack"
          aria-label="Загрузка данных по приватности"
        >
          <div className="grid">
            <div className="skeleton" />
            <div className="skeleton" />
            <div className="skeleton" />
            <div className="skeleton" />
          </div>
          <div className="skeleton" />
        </div>
      ) : null}

      {data ? (
        <>
          <section className="dashboard-hero">
            <article className="panel hero-panel">
              <div className="hero-panel-content">
                <div>
                  <p className="eyebrow">Запросы экспорта · 7 дней</p>
                  <div className="hero-number">
                    {number.format(data.exportRequests.last7Days)}
                  </div>
                </div>
                <p className="hero-caption">
                  Недавний спрос на приватный экспорт. Экран показывает только
                  состояние жизненного цикла и не позволяет открыть артефакты
                  экспорта или определить запрашивающий аккаунт.
                </p>
              </div>
            </article>

            <article className="panel quick-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Сигнал очистки</p>
                  <h2>Сроки хранения</h2>
                </div>
              </div>
              <div className="content-boundary-item">
                <span
                  className={
                    data.cleanup.overdue === 0
                      ? 'status-dot status-dot-live'
                      : 'security-dot'
                  }
                />
                {number.format(data.cleanup.overdue)} просроченных операций
                очистки
              </div>
              <p
                className={data.cleanup.overdue === 0 ? 'muted small' : 'error'}
              >
                {data.cleanup.overdue === 0
                  ? 'Просроченных незавершённых операций очистки экспорта нет.'
                  : 'Требуется внимание: одна или несколько операций очистки просрочены.'}
              </p>
            </article>
          </section>

          <section
            className="grid metric-section"
            aria-label="Сводка операций приватности"
          >
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Запросы экспорта</span>
                <span className="card-icon">R</span>
              </div>
              <div className="card-value">
                {number.format(data.exportRequests.total)}
              </div>
              <div className="card-detail">
                Все сохранённые квитанции подготовки
              </div>
            </article>

            <article className="card">
              <div className="card-topline">
                <span className="card-label">Артефакты экспорта</span>
                <span className="card-icon">A</span>
              </div>
              <div className="card-value">
                {number.format(data.exportArtifacts.total)}
              </div>
              <div className="card-detail">
                Записи жизненного цикла без содержимого артефактов
              </div>
            </article>

            <article className="card">
              <div className="card-topline">
                <span className="card-label">
                  Активные разрешения на скачивание
                </span>
                <span className="card-icon">G</span>
              </div>
              <div className="card-value">
                {number.format(data.activeDownloadGrants)}
              </div>
              <div className="card-detail">
                Неотозванные и ещё не истёкшие разрешения
              </div>
            </article>

            <article className="card">
              <div className="card-topline">
                <span className="card-label">Запросы удаления · 7 дней</span>
                <span className="card-icon">D</span>
              </div>
              <div className="card-value">
                {number.format(data.deletionReceipts.createdLast7Days)}
              </div>
              <div className="card-detail">
                {number.format(data.deletionReceipts.completedLast7Days)}{' '}
                завершено за 7 дней
              </div>
            </article>
          </section>

          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Экспорт данных</p>
                  <h2>Жизненный цикл артефактов</h2>
                </div>
              </div>
              <CountDistribution items={data.exportArtifacts.stateCounts} />
            </article>

            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Обработчик хранения</p>
                  <h2>Статусы очистки</h2>
                </div>
              </div>
              <CountDistribution items={data.cleanup.statusCounts} />
            </article>
          </section>

          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Удаление аккаунтов</p>
                  <h2>Статусы запросов</h2>
                </div>
              </div>
              <CountDistribution items={data.deletionReceipts.statusCounts} />
            </article>

            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Заблокированное удаление</p>
                  <h2>Коды блокировки</h2>
                </div>
              </div>
              <CountDistribution
                emptyLabel="Причины блокировки удаления сейчас не зафиксированы."
                items={data.deletionReceipts.blockerCodeCounts}
              />
            </article>
          </section>

          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Сбои экспорта</p>
                  <h2>Ограниченные коды сбоев</h2>
                </div>
              </div>
              <CountDistribution
                emptyLabel="Сбои артефактов экспорта сейчас не зафиксированы."
                items={data.exportArtifacts.failureCodeCounts}
              />
            </article>

            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Граница данных</p>
                  <h2>Без просмотра приватного содержимого</h2>
                </div>
              </div>
              <div className="editorial-boundary-copy">
                <p>
                  ID аккаунтов, ссылки на запросы, ключи объектов, имена файлов,
                  отпечатки, хэши статусных секретов и токенов скачивания
                  намеренно отсутствуют в ответе.
                </p>
                <p>
                  Консоль не предоставляет операции удаления, выдачи разрешений,
                  изменения артефактов или очистки. Для них нужен отдельно
                  проверенный контракт прав оператора и аудита.
                </p>
              </div>
            </article>
          </section>

          <p className="muted small operations-footnote">
            Обновлено {new Date(data.generatedAt).toLocaleString('ru-RU')}.
            {data.exportRequests.latestCreatedAt
              ? ` Последний запрос экспорта: ${new Date(data.exportRequests.latestCreatedAt).toLocaleString('ru-RU')}.`
              : ''}
            {data.deletionReceipts.latestCreatedAt
              ? ` Последний запрос удаления: ${new Date(data.deletionReceipts.latestCreatedAt).toLocaleString('ru-RU')}.`
              : ''}
          </p>
        </>
      ) : null}
    </>
  );
}
