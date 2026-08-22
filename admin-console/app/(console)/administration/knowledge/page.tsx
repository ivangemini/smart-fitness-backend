'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';

import { statusLabelRu } from '@/lib/ru-ui';

type ReviewItem = {
  versionId: string;
  articleId: string;
  slug: string;
  locale: string;
  version: number;
  riskTier: string;
  reviewState: string;
  humanReviewed: boolean;
  publishedAt: string | null;
  createdAt: string;
  claimCount: number;
  unapprovedClaimCount: number;
  quizItemCount: number;
  unapprovedQuizItemCount: number;
  sourceCount: number;
  nonAllowlistedSourceCount: number;
};
type SourceItem = {
  id: string;
  sourceType: string;
  title: string;
  publisher: string;
  url: string | null;
  doi: string | null;
  allowlisted: boolean;
  createdAt: string;
};
type ReviewResponse = { items: ReviewItem[] };
type SourcesResponse = { sources: SourceItem[] };

const readError = async (response: Response, fallback: string) => {
  const value = (await response.json().catch(() => null)) as {
    message?: string;
    error?: string;
  } | null;
  return value?.message || value?.error || fallback;
};

export default function KnowledgeAdministrationPage() {
  const router = useRouter();
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [sources, setSources] = useState<SourceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const reviewResponse = await fetch(
        '/api/admin/knowledge/review-queue?limit=50',
        { cache: 'no-store' },
      );
      if (reviewResponse.status === 401) {
        router.replace('/login');
        return;
      }
      if (reviewResponse.status === 403) {
        setItems([]);
        setSources([]);
        setError('У вашей роли нет права на изменение базы знаний.');
        return;
      }
      if (!reviewResponse.ok) {
        throw new Error(
          await readError(
            reviewResponse,
            'Не удалось загрузить очередь проверки.',
          ),
        );
      }
      setItems(((await reviewResponse.json()) as ReviewResponse).items);

      const sourcesResponse = await fetch(
        '/api/admin/knowledge/sources?limit=50',
        { cache: 'no-store' },
      );
      if (sourcesResponse.status === 401) {
        router.replace('/login');
        return;
      }
      if (sourcesResponse.status === 403) {
        setItems([]);
        setSources([]);
        setError('У вашей роли нет права на изменение базы знаний.');
        return;
      }
      if (!sourcesResponse.ok) {
        throw new Error(
          await readError(
            sourcesResponse,
            'Не удалось загрузить реестр источников.',
          ),
        );
      }
      setSources(((await sourcesResponse.json()) as SourcesResponse).sources);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : 'Не удалось загрузить очереди базы знаний.',
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  const reviewVersion = async (
    versionId: string,
    decision: 'approve' | 'reject',
  ) => {
    setBusy(`version:${versionId}`);
    setError(null);
    try {
      const response = await fetch(
        `/api/admin/knowledge/versions/${encodeURIComponent(versionId)}/review`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ decision }),
        },
      );
      if (!response.ok)
        throw new Error(
          await readError(response, 'Не удалось проверить версию.'),
        );
      await load();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : 'Не удалось проверить версию.',
      );
    } finally {
      setBusy(null);
    }
  };

  const publishVersion = async (versionId: string) => {
    const confirmed = window.confirm(
      `Опубликовать каноническую версию ${versionId}? После публикации материал станет доступен пользователям как действующая версия знаний.`,
    );
    if (!confirmed) return;

    setBusy(`version:${versionId}`);
    setError(null);
    try {
      const response = await fetch(
        `/api/admin/knowledge/versions/${encodeURIComponent(versionId)}/publish`,
        { method: 'POST' },
      );
      if (!response.ok)
        throw new Error(
          await readError(response, 'Не удалось опубликовать версию.'),
        );
      await load();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : 'Не удалось опубликовать версию.',
      );
    } finally {
      setBusy(null);
    }
  };

  const setAllowlisted = async (sourceId: string, allowlisted: boolean) => {
    const confirmed = window.confirm(
      allowlisted
        ? `Добавить источник ${sourceId} в доверенные? Он сможет удовлетворять требованиям публикации материалов.`
        : `Убрать источник ${sourceId} из доверенных? Зависимые материалы могут перестать проходить требования публикации.`,
    );
    if (!confirmed) return;

    setBusy(`source:${sourceId}`);
    setError(null);
    try {
      const response = await fetch(
        `/api/admin/knowledge/sources/${encodeURIComponent(sourceId)}/allowlist`,
        {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ allowlisted }),
        },
      );
      if (!response.ok)
        throw new Error(
          await readError(response, 'Не удалось изменить доверие к источнику.'),
        );
      await load();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : 'Не удалось изменить доверие к источнику.',
      );
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <header className="page-header">
        <div className="page-header-copy">
          <p className="eyebrow">Администрирование · Канонические материалы</p>
          <h1>Управление знаниями</h1>
          <p className="muted">
            Ручная проверка, публикация канонических версий и управление
            доверенными источниками. Сервер отклонит публикацию, если проверка
            утверждений, тестов или доказательств не завершена.
          </p>
        </div>
        <div className="page-header-actions">
          <Link className="secondary" href="/administration">
            Администрирование
          </Link>
          <button
            className="secondary"
            disabled={loading}
            onClick={() => void load()}
            type="button"
          >
            {loading ? 'Обновляем…' : 'Обновить'}
          </button>
        </div>
      </header>

      {error ? <p className="error">{error}</p> : null}

      <section className="panel users-panel">
        <div className="panel-header">
          <div>
            <p className="eyebrow">Редакционная очередь</p>
            <h2>Неопубликованные версии</h2>
          </div>
          <span className="muted small">Записей: {items.length}</span>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Версия</th>
                <th scope="col">Состояние</th>
                <th scope="col">Утверждения</th>
                <th scope="col">Тест</th>
                <th scope="col">Источники</th>
                <th scope="col">Действия</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => {
                const isBusy = busy === `version:${item.versionId}`;
                const publishReady =
                  item.reviewState === 'approved' &&
                  item.humanReviewed &&
                  item.unapprovedClaimCount === 0 &&
                  item.unapprovedQuizItemCount === 0 &&
                  item.nonAllowlistedSourceCount === 0 &&
                  (item.claimCount === 0 || item.sourceCount > 0);
                return (
                  <tr key={item.versionId}>
                    <td>
                      <strong>{item.slug}</strong>
                      <div className="muted small">
                        {item.locale} · v{item.version} ·{' '}
                        {statusLabelRu(item.riskTier)}
                      </div>
                      <div className="mono-value small">{item.versionId}</div>
                    </td>
                    <td>
                      {statusLabelRu(item.reviewState)}
                      <div className="muted small">
                        проверено человеком: {item.humanReviewed ? 'да' : 'нет'}
                      </div>
                    </td>
                    <td>
                      {item.claimCount}
                      <div className="muted small">
                        ожидают: {item.unapprovedClaimCount}
                      </div>
                    </td>
                    <td>
                      {item.quizItemCount}
                      <div className="muted small">
                        ожидают: {item.unapprovedQuizItemCount}
                      </div>
                    </td>
                    <td>
                      {item.sourceCount}
                      <div className="muted small">
                        заблокировано: {item.nonAllowlistedSourceCount}
                      </div>
                    </td>
                    <td>
                      <div className="page-header-actions">
                        {item.reviewState === 'review_ready' ? (
                          <>
                            <button
                              className="secondary"
                              disabled={isBusy}
                              onClick={() =>
                                void reviewVersion(item.versionId, 'approve')
                              }
                              type="button"
                            >
                              Одобрить
                            </button>
                            <button
                              className="secondary"
                              disabled={isBusy}
                              onClick={() =>
                                void reviewVersion(item.versionId, 'reject')
                              }
                              type="button"
                            >
                              Отклонить
                            </button>
                          </>
                        ) : null}
                        {item.reviewState === 'approved' ? (
                          <button
                            className="secondary"
                            disabled={isBusy || !publishReady}
                            onClick={() => void publishVersion(item.versionId)}
                            title={
                              publishReady
                                ? 'Опубликовать каноническую версию'
                                : 'Сначала завершите все проверки и требования к источникам'
                            }
                            type="button"
                          >
                            Опубликовать
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!loading && items.length === 0 ? (
          <div className="empty-state">Неопубликованных версий нет.</div>
        ) : null}
      </section>

      <section className="panel users-panel">
        <div className="panel-header">
          <div>
            <p className="eyebrow">Реестр доказательств</p>
            <h2>Доверенные источники</h2>
          </div>
          <span className="muted small">Записей: {sources.length}</span>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Источник</th>
                <th scope="col">Тип</th>
                <th scope="col">Ссылка</th>
                <th scope="col">Статус</th>
                <th scope="col">Действие</th>
              </tr>
            </thead>
            <tbody>
              {sources.map((source) => {
                const isBusy = busy === `source:${source.id}`;
                return (
                  <tr key={source.id}>
                    <td>
                      <strong>{source.title}</strong>
                      <div className="muted small">{source.publisher}</div>
                    </td>
                    <td>{source.sourceType}</td>
                    <td className="small">{source.doi ?? source.url ?? '—'}</td>
                    <td>{source.allowlisted ? 'Разрешён' : 'Заблокирован'}</td>
                    <td>
                      <button
                        className="secondary"
                        disabled={isBusy}
                        onClick={() =>
                          void setAllowlisted(source.id, !source.allowlisted)
                        }
                        type="button"
                      >
                        {source.allowlisted
                          ? 'Убрать из доверенных'
                          : 'Разрешить'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!loading && sources.length === 0 ? (
          <div className="empty-state">Источников знаний пока нет.</div>
        ) : null}
      </section>
    </>
  );
}
