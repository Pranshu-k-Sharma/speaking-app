import { formatDuration } from '../services/sessionSummary.js'

function SessionSummary({ language, summary, saveStatus, saveError }) {
  return (
    <section className="session-summary" aria-labelledby="summary-title" aria-live="polite">
      <div className="summary-heading">
        <div>
          <p className="eyebrow">NICE WORK</p>
          <h2 id="summary-title">Session summary</h2>
        </div>
        <span className="summary-language">{language}</span>
      </div>
      {saveStatus === 'saving' && <p className="summary-save-status" role="status">Saving your private summary...</p>}
      {saveStatus === 'saved' && <p className="summary-save-status" role="status">Summary saved to your account. The transcript is not saved.</p>}
      {saveError && <p className="summary-save-error" role="alert">{saveError}</p>}

      <div className="summary-metrics">
        <div className="summary-metric">
          <span className="summary-value">{formatDuration(summary.speakingSeconds)}</span>
          <span className="summary-label">Speaking time</span>
          <span className="summary-caption">
            {summary.speakingTimeEstimated ? 'Estimated from transcript' : 'Estimated from detected speech'}
          </span>
        </div>
        <div className="summary-metric">
          <span className="summary-value">{summary.fillerTotal}</span>
          <span className="summary-label">Filler words</span>
          <span className="summary-caption">Detected in transcript</span>
        </div>
        <div className="summary-metric">
          <span className="summary-value">
            {summary.feedbackStatus === 'complete' ? summary.mistakes.length : '—'}
          </span>
          <span className="summary-label">Grammar notes</span>
          <span className="summary-caption">
            {summary.feedbackStatus === 'loading' ? 'Reviewing transcript' : 'AI review'}
          </span>
        </div>
      </div>

      <div className="summary-details">
        <div className="summary-detail">
          <h3>Filler words</h3>
          {summary.fillerItems.length ? (
            <ul className="filler-list">
              {summary.fillerItems.map(({ phrase, count }) => (
                <li key={phrase}><span>{phrase}</span><strong>{count}</strong></li>
              ))}
            </ul>
          ) : (
            <p className="summary-empty">No common filler words detected.</p>
          )}
        </div>
        <div className="summary-detail">
          <h3>Grammar</h3>
          {summary.feedbackStatus === 'loading' && (
            <p className="summary-empty" role="status">Reviewing your transcript...</p>
          )}
          {summary.feedbackStatus === 'empty' && (
            <p className="summary-empty">Add spoken words to get grammar feedback.</p>
          )}
          {summary.feedbackStatus === 'error' && (
            <p className="summary-feedback-error" role="alert">{summary.feedbackError}</p>
          )}
          {summary.feedbackStatus === 'complete' && summary.mistakes.length === 0 && (
            <p className="summary-empty">No clear grammar mistakes found.</p>
          )}
          {summary.feedbackStatus === 'complete' && summary.mistakes.length > 0 && (
            <ul className="grammar-list">
              {summary.mistakes.map((mistake, index) => (
                <li key={`${mistake.original}-${index}`}>
                  <p>
                    <span className="grammar-original">{mistake.original}</span>
                    <span className="grammar-arrow" aria-hidden="true">→</span>
                    <strong>{mistake.correction}</strong>
                  </p>
                  <small>{mistake.explanation}</small>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <p className="summary-disclaimer">Filler counts are transcript-based, and speaking time is an estimate. Speech recognition can mishear words.</p>
    </section>
  )
}

export default SessionSummary
