'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';

import type { AdminContentUsage } from '@/lib/admin-types';
import { labelForCountKeyRu } from '@/lib/ru-ui';

const number = new Intl.NumberFormat('ru-RU');

export default function ContentUsagePage() {
  const router = useRouter();
  const [data, setData] = useState<AdminContentUsage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const response = await fetch('/api/admin/content', { cache: 'no-store' });
      if (response.status === 401 || response.status === 403) {
        router.replace('/login');
        return;
      }
      if (!response.ok) throw new Error('content operations request failed');
      setData((await response.json()) as AdminContentUsage);
    } catch {
      setError('Не удалось загрузить данные использования контента.');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  const totalRecords = useMemo(() => {
    if (!data) return 0;
    return (
      data.customExercises.total +
      data.trainingPrograms.total +
      data.mealTemplates.total +
      data.nutritionLibraryItems.total
    );
  }, [data]);

  const maxKindCount = Math.max(
    1,
    ...(data?.nutritionLibraryItems.kindCounts.map((item) => item.count) ?? [
      1,
    ]),
  );

  return (
    <>
      <header className="page-header">
        <div className="page-header-copy">
          <p className="eyebrow">Контент продукта</p>
          <h1>Контент и использование</h1>
          <p className="muted">
            Агрегированное использование программ, упражнений и функций
            библиотеки питания, принадлежащих аккаунтам. Пользовательские
            названия и содержимое остаются приватными.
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
          aria-label="Загрузка контента и использования"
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
                  <p className="eyebrow">Сохранённые записи продукта</p>
                  <div className="hero-number">
                    {number.format(totalRecords)}
                  </div>
                </div>
                <p className="hero-caption">
                  Неудалённые пользовательские упражнения, тренировочные
                  программы, шаблоны приёмов пищи и записи библиотеки питания.
                  Этот показатель отражает использование сохранённых функций, а
                  не качество контента или результат пользователя.
                </p>
              </div>
            </article>

            <article className="panel quick-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Граница данных</p>
                  <h2>Только агрегаты</h2>
                </div>
              </div>
              <div className="content-boundary-item">
                <span className="status-dot status-dot-live" />
                Счётчики и число уникальных аккаунтов
              </div>
              <div className="content-boundary-item">
                <span className="security-dot" />
                Имена, описания и JSON payload не показываются
              </div>
              <div className="content-boundary-item">
                <span className="security-dot" />
                Нет элементов межаккаунтного редактирования
              </div>
            </article>
          </section>

          <section
            className="grid metric-section"
            aria-label="Сводка по контенту и использованию"
          >
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Пользовательские упражнения</span>
                <span className="card-icon">E</span>
              </div>
              <div className="card-value">
                {number.format(data.customExercises.total)}
              </div>
              <div className="card-detail">
                {number.format(data.customExercises.uniqueUsers)} аккаунтов
                используют пользовательские упражнения
              </div>
            </article>

            <article className="card">
              <div className="card-topline">
                <span className="card-label">Тренировочные программы</span>
                <span className="card-icon">P</span>
              </div>
              <div className="card-value">
                {number.format(data.trainingPrograms.total)}
              </div>
              <div className="card-detail">
                {number.format(data.trainingPrograms.active)} активных ·{' '}
                {number.format(data.trainingPrograms.uniqueUsers)} аккаунтов
              </div>
            </article>

            <article className="card">
              <div className="card-topline">
                <span className="card-label">Шаблоны приёмов пищи</span>
                <span className="card-icon">M</span>
              </div>
              <div className="card-value">
                {number.format(data.mealTemplates.total)}
              </div>
              <div className="card-detail">
                {number.format(data.mealTemplates.uniqueUsers)} аккаунтов с
                сохранёнными шаблонами
              </div>
            </article>

            <article className="card">
              <div className="card-topline">
                <span className="card-label">Библиотека питания</span>
                <span className="card-icon">N</span>
              </div>
              <div className="card-value">
                {number.format(data.nutritionLibraryItems.total)}
              </div>
              <div className="card-detail">
                {number.format(data.nutritionLibraryItems.uniqueUsers)}{' '}
                аккаунтов с сохранёнными элементами
              </div>
            </article>
          </section>

          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Библиотека питания</p>
                  <h2>Типы сохранённых элементов</h2>
                </div>
              </div>
              <div className="distribution-list">
                {data.nutritionLibraryItems.kindCounts.length === 0 ? (
                  <p className="muted small">
                    Нет сохранённых элементов библиотеки питания.
                  </p>
                ) : (
                  data.nutritionLibraryItems.kindCounts.map((item) => (
                    <div className="distribution-row" key={item.key}>
                      <div className="distribution-copy">
                        <span>{labelForCountKeyRu(item.key)}</span>
                        <strong>{number.format(item.count)}</strong>
                      </div>
                      <div className="distribution-track">
                        <span
                          style={{
                            width: `${Math.max(4, (item.count / maxKindCount) * 100)}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </article>

            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Редакционная граница</p>
                  <h2>Почему это не редактор</h2>
                </div>
              </div>
              <div className="editorial-boundary-copy">
                <p>
                  Эти записи принадлежат отдельным аккаунтам и синхронизируются
                  как приватное состояние продукта. Админ-редактор не должен
                  перезаписывать их между аккаунтами.
                </p>
                <p>
                  Общему каноническому контенту нужна собственная проверенная
                  модель владения, публикации и аудита до появления здесь
                  операций записи.
                </p>
              </div>
            </article>
          </section>

          <p className="muted small operations-footnote">
            Обновлено {new Date(data.generatedAt).toLocaleString('ru-RU')}.
          </p>
        </>
      ) : null}
    </>
  );
}
