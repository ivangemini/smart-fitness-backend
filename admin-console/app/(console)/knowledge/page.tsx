'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';

import { CountDistribution } from '@/components/count-distribution';
import type { AdminKnowledgeOperations } from '@/lib/admin-types';

const number = new Intl.NumberFormat('en-US');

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
      setError('Knowledge operations data could not be loaded.');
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
          <p className="eyebrow">Canonical education</p>
          <h1>Knowledge Operations</h1>
          <p className="muted">
            Publication, evidence and quiz-bank health for shared canonical
            Knowledge. Editorial text, source URLs and answer keys remain behind
            the aggregate boundary.
          </p>
        </div>
        <div className="page-header-actions">
          <button
            className="secondary"
            disabled={loading}
            onClick={() => void load()}
            type="button"
          >
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
      </header>

      {error ? <p className="error">{error}</p> : null}
      {!data && !error ? (
        <div
          className="loading-stack"
          aria-label="Loading Knowledge operations"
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
                  <p className="eyebrow">Published versions</p>
                  <div className="hero-number">
                    {number.format(data.versions.published)}
                  </div>
                </div>
                <p className="hero-caption">
                  Immutable localized article versions currently marked as
                  published. Approval and publication remain backend editorial
                  authority, not an admin-console write action.
                </p>
              </div>
            </article>

            <article className="panel quick-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Integrity signal</p>
                  <h2>Tier-3 review gate</h2>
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
                published Tier-3 versions without human review
              </div>
              <p
                className={
                  data.versions.tier3PublishedWithoutHumanReview === 0
                    ? 'muted small'
                    : 'error'
                }
              >
                {data.versions.tier3PublishedWithoutHumanReview === 0
                  ? 'No publication-gate violation is visible in the current aggregate.'
                  : 'Attention required: the canonical Tier-3 publication invariant is violated.'}
              </p>
            </article>
          </section>

          <section
            className="grid metric-section"
            aria-label="Knowledge summary"
          >
            <article className="card">
              <div className="card-topline">
                <span className="card-label">Concepts</span>
                <span className="card-icon">C</span>
              </div>
              <div className="card-value">
                {number.format(data.concepts.total)}
              </div>
              <div className="card-detail">Stable educational concepts</div>
            </article>

            <article className="card">
              <div className="card-topline">
                <span className="card-label">Articles</span>
                <span className="card-icon">A</span>
              </div>
              <div className="card-value">
                {number.format(data.articles.total)}
              </div>
              <div className="card-detail">
                {number.format(data.versions.total)} localized versions
              </div>
            </article>

            <article className="card">
              <div className="card-topline">
                <span className="card-label">Evidence sources</span>
                <span className="card-icon">S</span>
              </div>
              <div className="card-value">
                {number.format(data.sources.total)}
              </div>
              <div className="card-detail">
                {number.format(data.sources.allowlisted)} allowlisted
              </div>
            </article>

            <article className="card">
              <div className="card-topline">
                <span className="card-label">Quiz items</span>
                <span className="card-icon">Q</span>
              </div>
              <div className="card-value">
                {number.format(data.quizItems.total)}
              </div>
              <div className="card-detail">
                {number.format(data.claims.total)} linked claim records
              </div>
            </article>
          </section>

          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Article versions</p>
                  <h2>Review states</h2>
                </div>
                <span className="muted small">
                  {number.format(data.versions.approvedUnpublished)} approved,
                  unpublished
                </span>
              </div>
              <CountDistribution items={data.versions.reviewStateCounts} />
            </article>

            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Articles</p>
                  <h2>Risk tiers</h2>
                </div>
              </div>
              <CountDistribution items={data.articles.riskTierCounts} />
            </article>
          </section>

          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Evidence</p>
                  <h2>Claim strength</h2>
                </div>
              </div>
              <CountDistribution items={data.claims.evidenceStrengthCounts} />
            </article>

            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Question bank</p>
                  <h2>Question types</h2>
                </div>
              </div>
              <CountDistribution items={data.quizItems.questionTypeCounts} />
            </article>
          </section>

          <section className="operations-split">
            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Localization</p>
                  <h2>Version locales</h2>
                </div>
              </div>
              <CountDistribution items={data.versions.localeCounts} />
            </article>

            <article className="panel distribution-panel">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Evidence registry</p>
                  <h2>Source types</h2>
                </div>
              </div>
              <CountDistribution items={data.sources.sourceTypeCounts} />
            </article>
          </section>

          <article className="panel boundary-panel">
            <div className="panel-header">
              <div>
                <p className="eyebrow">Privacy & authority</p>
                <h2>Read-only canonical telemetry</h2>
              </div>
            </div>
            <div className="editorial-boundary-copy">
              <p>
                This surface exposes counts, states and integrity signals only.
                It does not expose article bodies, claim text, source URLs,
                provider metadata, quiz options, correct answers or feedback.
              </p>
              <p>
                Publication, approval and evidence changes require a separately
                reviewed editorial authorization and durable audit contract.
              </p>
            </div>
          </article>

          <p className="muted small operations-footnote">
            Updated {new Date(data.generatedAt).toLocaleString()}.
            {data.versions.latestCreatedAt
              ? ` Latest version record ${new Date(data.versions.latestCreatedAt).toLocaleString()}.`
              : ''}
          </p>
        </>
      ) : null}
    </>
  );
}
