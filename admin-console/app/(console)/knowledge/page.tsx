'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';

import { CountDistribution } from '@/components/count-distribution';
import type { AdminKnowledgeOperations } from '@/lib/admin-types';

const number = new Intl.NumberFormat('ru-RU');

export default function KnowledgeOperationsPage() {
  const router = useRouter();
  const [data, setData] = useState<AdminKnowledgeOperations | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch('/api/admin/knowledge', {
        cache: 'no-store',
      });
      if (response.status === 401 || response.status === 403) {
        router.replace('/login');
        return;
      }
      if (!response.ok) throw new Error('knowledge operations request failed');
      setData((await response.json()) as AdminKnowledgeOperations);
    } catch {
      setError('Не удалось загрузить данные раздела «Знания».');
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
          <p className="eyebrow">База знаний</p>
          <h1>Знания</h1>
          <p className="muted">
            Состояние публикаций, доказательной базы, банка вопросов и
            агрегированных состояний обучения. Тексты статей, URL источников,
            ключи ответов и данные обучения отдельных пользователей здесь не
            показываются.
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
        <div className="loading-stack" aria-label="Загрузка раздела «Знания»">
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
                  <p className="eyebrow">Опубликованные версии</p>
                  <div className="hero-number">
                    {number.format(data.versions.published)}
                  </div>
                </div>
                <p className="hero-caption">
                  Опубликованные неизменяемые локализованные версии. Право
                  одобрения и публикации остаётся за редакционным контуром
                  backend.
                </p>
              </div>
            </article>
            <article className="panel quick-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Сигнал целостности</p>
                  <h2>Проверка Tier-3</h2>
                </div>
              </div>
              <div className="content-boundary-item">
                <span
                  className={
                    data.versions.tier3PublishedWithoutHumanReview === 0
                      ? 'status-dot status-dot-live'
                      : 'security-dot'
                  }
                />
                {number.format(data.versions.tier3PublishedWithoutHumanReview)}{' '}
                опубликованных версий Tier-3 без проверки человеком
              </div>
              <p
                className={
                  data.versions.tier3PublishedWithoutHumanReview === 0
                    ? 'muted small'
                    : 'error'
                }
              >
                {data.versions.tier3PublishedWithoutHumanReview === 0
                  ? 'Нарушений инварианта публикации в текущем агрегате нет.'
                  : 'Требуется внимание: инвариант публикации Tier-3 нарушен.'}
              </p>
            </article>
          </section>

          <section
            className="grid metric-section"
            aria-label="Сводка по знаниям"
          >
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Концепции</span>
                <span className="card-icon">C</span>
              </div>
              <div className="card-value">
                {number.format(data.concepts.total)}
              </div>
              <div className="card-detail">
                Стабильные образовательные концепции
              </div>
            </article>
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Статьи</span>
                <span className="card-icon">A</span>
              </div>
              <div className="card-value">
                {number.format(data.articles.total)}
              </div>
              <div className="card-detail">
                {number.format(data.versions.total)} локализованных версий
              </div>
            </article>
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Источники доказательств</span>
                <span className="card-icon">S</span>
              </div>
              <div className="card-value">
                {number.format(data.sources.total)}
              </div>
              <div className="card-detail">
                {number.format(data.sources.allowlisted)} в списке разрешённых
              </div>
            </article>
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Вопросы</span>
                <span className="card-icon">Q</span>
              </div>
              <div className="card-value">
                {number.format(data.quizItems.total)}
              </div>
              <div className="card-detail">
                {number.format(data.claims.total)} связанных утверждений
              </div>
            </article>
          </section>

          <section className="metric-section">
            <div className="section-heading">
              <div>
                <p className="eyebrow">Телеметрия обучения</p>
                <h2>Использование обучения аккаунтами</h2>
              </div>
              <span className="muted small">
                Только агрегированные данные точных версий
              </span>
            </div>
            <div className="grid" aria-label="Сводка состояний обучения">
              <article className="card">
                <div className="card-topline">
                  <span className="card-label">Состояния обучения</span>
                  <span className="card-icon">LS</span>
                </div>
                <div className="card-value">
                  {number.format(data.learning.totalStates)}
                </div>
                <div className="card-detail">
                  Записи состояний для точных версий статей
                </div>
              </article>
              <article className="card">
                <div className="card-topline">
                  <span className="card-label">Уникальные учащиеся</span>
                  <span className="card-icon">U</span>
                </div>
                <div className="card-value">
                  {number.format(data.learning.uniqueLearners)}
                </div>
                <div className="card-detail">
                  Аккаунты, у которых есть состояние обучения
                </div>
              </article>
              <article className="card">
                <div className="card-topline">
                  <span className="card-label">Прочтения · 7 дней</span>
                  <span className="card-icon">7</span>
                </div>
                <div className="card-value">
                  {number.format(data.learning.readsLast7Days)}
                </div>
                <div className="card-detail">
                  События прочтения, записанные за семь дней
                </div>
              </article>
              <article className="card">
                <div className="card-topline">
                  <span className="card-label">Понято · 7 дней</span>
                  <span className="card-icon">✓</span>
                </div>
                <div className="card-value">
                  {number.format(data.learning.understoodLast7Days)}
                </div>
                <div className="card-detail">
                  {number.format(data.learning.understoodTotal)} состояний
                  «понято» всего
                </div>
              </article>
            </div>
          </section>

          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Версии статей</p>
                  <h2>Состояния проверки</h2>
                </div>
                <span className="muted small">
                  {number.format(data.versions.approvedUnpublished)} одобрено,
                  но не опубликовано
                </span>
              </div>
              <CountDistribution items={data.versions.reviewStateCounts} />
            </article>
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Статьи</p>
                  <h2>Уровни риска</h2>
                </div>
              </div>
              <CountDistribution items={data.articles.riskTierCounts} />
            </article>
          </section>
          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Доказательства</p>
                  <h2>Сила утверждений</h2>
                </div>
              </div>
              <CountDistribution items={data.claims.evidenceStrengthCounts} />
            </article>
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Банк вопросов</p>
                  <h2>Типы вопросов</h2>
                </div>
              </div>
              <CountDistribution items={data.quizItems.questionTypeCounts} />
            </article>
          </section>
          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Локализация</p>
                  <h2>Локали версий</h2>
                </div>
              </div>
              <CountDistribution items={data.versions.localeCounts} />
            </article>
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Реестр доказательств</p>
                  <h2>Типы источников</h2>
                </div>
              </div>
              <CountDistribution items={data.sources.sourceTypeCounts} />
            </article>
          </section>

          <article className="panel boundary-panel">
            <div>
              <p className="eyebrow">Приватность и полномочия</p>
              <h2>Каноническая и учебная телеметрия только для чтения</h2>
            </div>
            <div className="editorial-boundary-copy">
              <p>
                Возвращаются только счётчики, состояния и сигналы целостности.
                Тексты статей и утверждений, URL источников, метаданные
                провайдеров, варианты и правильные ответы викторин, обратная
                связь, идентичности аккаунтов и данные отдельных вопросов не
                возвращаются.
              </p>
              <p>
                Изменение публикаций и доказательств остаётся отдельным
                редакционным полномочием, а изменение состояния обучения —
                полномочием аутентифицированного аккаунта.
              </p>
            </div>
          </article>

          <p className="muted small operations-footnote">
            Обновлено {new Date(data.generatedAt).toLocaleString('ru-RU')}.
            {data.versions.latestCreatedAt
              ? ` Последняя каноническая версия: ${new Date(data.versions.latestCreatedAt).toLocaleString('ru-RU')}.`
              : ''}
            {data.learning.latestActivityAt
              ? ` Последняя учебная активность: ${new Date(data.learning.latestActivityAt).toLocaleString('ru-RU')}.`
              : ''}
          </p>
        </>
      ) : null}
    </>
  );
}
