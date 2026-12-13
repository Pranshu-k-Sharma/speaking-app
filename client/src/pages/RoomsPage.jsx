import { Link } from 'react-router-dom'

function formatDuration(seconds) {
  const minutes = Math.floor(seconds / 60)
  const remainingSeconds = seconds % 60
  return `${minutes}:${remainingSeconds.toString().padStart(2, '0')}`
}

function formatSessionDate(value) {
  return new Date(value).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

function RoomsPage({ rooms, sessions, roomsRealtimeStatus }) {
  return (
    <>
      <section className="rooms-page-intro" aria-labelledby="page-title">
        <div>
          <p className="eyebrow">YOUR PRACTICE</p>
          <h1 id="page-title">Your rooms</h1>
          <p className="intro-copy">Pick up where you left off, or start a fresh conversation.</p>
        </div>
        <Link className="create-button create-button-link" to="/">
          New room <span aria-hidden="true">↗</span>
        </Link>
      </section>

      <section className="rooms-page-panel" aria-labelledby="room-list-title">
        <div className="rooms-heading">
          <div>
            <p className="eyebrow">YOUR ACCOUNT</p>
            <h2 id="room-list-title">All rooms <span className="room-count">{rooms.length}</span></h2>
          </div>
          <div className="rooms-heading-meta">
            <span className="rooms-caption">Newest first</span>
            <span className={`rooms-realtime-status rooms-realtime-${roomsRealtimeStatus}`} role="status">
              <span aria-hidden="true" />
              {roomsRealtimeStatus === 'connected'
                ? 'Live updates on'
                : roomsRealtimeStatus === 'error'
                  ? 'Live updates offline'
                  : 'Connecting live updates'}
            </span>
          </div>
        </div>

        {rooms.length === 0 ? (
          <div className="empty-state">
            <div className="empty-art" aria-hidden="true">
              <span className="empty-art-line" />
              <span className="empty-art-dot" />
            </div>
            <h3>No rooms yet.</h3>
            <p>Create a room to choose your language, topic, and practice mode.</p>
            <Link className="text-link" to="/">Set up your first room <span aria-hidden="true">↗</span></Link>
          </div>
        ) : (
          <ul className="room-list">
            {rooms.map((room) => {
              const mode = String(room.mode).toLowerCase()
              const modeLabel = mode.charAt(0).toUpperCase() + mode.slice(1)
              return (
              <li className="room-item" key={room.id}>
                <span className={`room-mark ${mode === 'solo' ? 'room-mark-solo' : mode === 'peer' ? 'room-mark-peer' : 'room-mark-live'}`} aria-hidden="true">
                  {mode === 'solo' ? 'S' : mode === 'peer' ? 'P' : 'L'}
                </span>
                <div className="room-details">
                  <h3>{room.topic}</h3>
                  <p>{room.language} <span>·</span> {room.level}</p>
                </div>
                <span className={`mode-tag ${mode === 'solo' ? 'solo-tag' : mode === 'peer' ? 'peer-tag' : 'live-tag'}`}>{modeLabel}</span>
                {mode === 'solo' && (
                  <Link className="room-open-link" to={`/rooms/${room.id}`} aria-label={`Open ${room.topic} solo room`}>
                    Open <span aria-hidden="true">↗</span>
                  </Link>
                )}
                {mode === 'peer' && (
                  <Link className="room-open-link" to={`/peer/${room.id}`} aria-label={`Open ${room.topic} peer room`}>
                    Open <span aria-hidden="true">↗</span>
                  </Link>
                )}
                {mode === 'live' && (
                  <Link className="room-open-link" to={`/live/${room.id}`} aria-label={`Open ${room.topic} Live room`}>
                    Open <span aria-hidden="true">↗</span>
                  </Link>
                )}
              </li>
              )
            })}
          </ul>
        )}

        <div className="rooms-note">
          <span className="note-mark" aria-hidden="true">i</span>
          <p>Only you can access these rooms and saved session summaries.</p>
        </div>
      </section>

      <section className="rooms-page-panel session-history-panel" aria-labelledby="session-history-title">
        <div className="rooms-heading">
          <div>
            <p className="eyebrow">YOUR PRACTICE</p>
            <h2 id="session-history-title">Recent sessions <span className="room-count">{sessions.length}</span></h2>
          </div>
          <span className="rooms-caption">Newest first</span>
        </div>
        {sessions.length === 0 ? (
          <p className="session-history-empty">Finish a solo practice to save its private summary here.</p>
        ) : (
          <ul className="room-list">
            {sessions.map((session) => {
              const room = rooms.find((item) => item.id === session.roomId)
              return (
                <li className="room-item session-history-item" key={session.id}>
                  <span className="room-mark room-mark-solo" aria-hidden="true">S</span>
                  <div className="room-details">
                    <h3>{room?.topic || 'Practice session'}</h3>
                    <p>{formatSessionDate(session.createdAt)}</p>
                    <p>
                      {formatDuration(session.speakingSeconds)} speaking
                      <span>·</span>{session.fillerTotal} filler words
                      <span>·</span>{session.feedbackStatus === 'complete' ? session.mistakes.length : '—'} grammar notes
                    </p>
                    <details className="session-history-disclosure">
                      <summary>View saved summary</summary>
                      <div className="session-history-feedback">
                        <strong>Filler words</strong>
                        {session.fillerItems.length ? (
                          <ul>
                            {session.fillerItems.map(({ phrase, count }) => (
                              <li key={phrase}>{phrase}: {count}</li>
                            ))}
                          </ul>
                        ) : <p>No common filler words detected.</p>}
                        <strong>Grammar</strong>
                        {session.feedbackStatus === 'pending' && <p>Feedback was still being processed when you left.</p>}
                        {session.feedbackStatus === 'empty' && <p>No transcript was available for feedback.</p>}
                        {session.feedbackStatus === 'error' && <p>Grammar feedback could not be generated.</p>}
                        {session.feedbackStatus === 'complete' && session.mistakes.length === 0 && <p>No clear grammar mistakes found.</p>}
                        {session.mistakes.length > 0 && (
                          <ul>
                            {session.mistakes.map((mistake, index) => (
                              <li key={`${mistake.original}-${index}`}>
                                <span>{mistake.original} → {mistake.correction}</span>
                                <small>{mistake.explanation}</small>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </details>
                  </div>
                  {room && <span className="mode-tag solo-tag">{room.language}</span>}
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </>
  )
}

export default RoomsPage