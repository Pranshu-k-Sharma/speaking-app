import { useState } from 'react'
import { Link } from 'react-router-dom'

const languages = ['English', 'Hindi', 'Spanish']
const levels = ['Beginner', 'Intermediate', 'Advanced']
const modes = ['solo', 'peer', 'live']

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

function RoomsPage({ rooms, sessions, roomsRealtimeStatus, currentUserId, onUpdateRoom, onDeleteRoom }) {
  const [languageFilter, setLanguageFilter] = useState('')
  const [levelFilter, setLevelFilter] = useState('')
  const [modeFilter, setModeFilter] = useState('')
  const [editingRoomId, setEditingRoomId] = useState(null)
  const [editDetails, setEditDetails] = useState(null)
  const [savingRoom, setSavingRoom] = useState(false)
  const [deletingRoomId, setDeletingRoomId] = useState(null)
  const [roomActionError, setRoomActionError] = useState('')

  const visibleRooms = rooms.filter((room) => (
    (!languageFilter || room.language === languageFilter)
    && (!levelFilter || room.level === levelFilter)
    && (!modeFilter || String(room.mode).toLowerCase() === modeFilter)
  ))

  function startEditing(room) {
    setEditingRoomId(room.id)
    setEditDetails({
      language: room.language,
      level: room.level,
      topic: room.topic,
      mode: String(room.mode).toLowerCase(),
    })
    setRoomActionError('')
  }

  async function handleEditSubmit(event, roomId) {
    event.preventDefault()
    setRoomActionError('')
    const topic = editDetails.topic.trim()
    if (!topic) {
      setRoomActionError('Topic cannot be empty.')
      return
    }

    setSavingRoom(true)
    try {
      await onUpdateRoom(roomId, { ...editDetails, topic })
      setEditingRoomId(null)
      setEditDetails(null)
    } catch (error) {
      setRoomActionError(error.message || 'Could not update this room. Please try again.')
    } finally {
      setSavingRoom(false)
    }
  }

  async function handleDelete(room) {
    if (!window.confirm(`Delete "${room.topic}"? This cannot be undone.`)) return

    setRoomActionError('')
    setDeletingRoomId(room.id)
    try {
      await onDeleteRoom(room.id)
    } catch (error) {
      setRoomActionError(error.message || 'Could not delete this room. Please try again.')
    } finally {
      setDeletingRoomId(null)
    }
  }

  return (
    <>
      <section className="rooms-page-intro" aria-labelledby="page-title">
        <div>
          <p className="eyebrow">YOUR PRACTICE</p>
          <h1 id="page-title">Practice rooms</h1>
          <p className="intro-copy">Find a room to join, or pick up where you left off.</p>
        </div>
        <Link className="create-button create-button-link" to="/">
          New room <span aria-hidden="true">↗</span>
        </Link>
      </section>

      <section className="rooms-page-panel" aria-labelledby="room-list-title">
        <div className="rooms-heading">
          <div>
            <p className="eyebrow">SPEAKING PRACTICE</p>
            <h2 id="room-list-title">All rooms <span className="room-count">{visibleRooms.length}</span></h2>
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

        <div className="room-filters" role="group" aria-label="Filter rooms">
          <label className="room-filter">
            <span>Language</span>
            <select value={languageFilter} onChange={(event) => setLanguageFilter(event.target.value)}>
              <option value="">All languages</option>
              {languages.map((language) => <option key={language} value={language}>{language}</option>)}
            </select>
          </label>
          <label className="room-filter">
            <span>Level</span>
            <select value={levelFilter} onChange={(event) => setLevelFilter(event.target.value)}>
              <option value="">All levels</option>
              {levels.map((level) => <option key={level} value={level}>{level}</option>)}
            </select>
          </label>
          <label className="room-filter">
            <span>Mode</span>
            <select value={modeFilter} onChange={(event) => setModeFilter(event.target.value)}>
              <option value="">All modes</option>
              {modes.map((mode) => (
                <option key={mode} value={mode}>{mode.charAt(0).toUpperCase() + mode.slice(1)}</option>
              ))}
            </select>
          </label>
        </div>

        {roomActionError && <p className="room-action-error" role="alert">{roomActionError}</p>}

        {rooms.length === 0 ? (
          <div className="empty-state">
            <div className="empty-art" aria-hidden="true">
              <span className="empty-art-line" />
              <span className="empty-art-dot" />
            </div>
            <h3>No rooms yet.</h3>
            <p>Create a room to choose your language, topic, and practice mode.</p>
            <Link className="text-link" to="/">Set up a room <span aria-hidden="true">↗</span></Link>
          </div>
        ) : visibleRooms.length === 0 ? (
          <div className="empty-state room-filter-empty">
            <h3>No matching rooms.</h3>
            <p>Try changing or clearing your filters.</p>
          </div>
        ) : (
          <ul className="room-list">
            {visibleRooms.map((room) => {
              const mode = String(room.mode).toLowerCase()
              const modeLabel = mode.charAt(0).toUpperCase() + mode.slice(1)
              const isOwner = room.ownerId === currentUserId
              return (
                <li className={`room-item${editingRoomId === room.id ? ' room-item-editing' : ''}`} key={room.id}>
                  <span className={`room-mark ${mode === 'solo' ? 'room-mark-solo' : mode === 'peer' ? 'room-mark-peer' : 'room-mark-live'}`} aria-hidden="true">
                    {mode === 'solo' ? 'S' : mode === 'peer' ? 'P' : 'L'}
                  </span>
                  {editingRoomId === room.id ? (
                    <form className="room-edit-form" onSubmit={(event) => handleEditSubmit(event, room.id)}>
                      <label className="room-edit-field">
                        <span>Topic</span>
                        <input
                          required
                          maxLength={120}
                          value={editDetails.topic}
                          onChange={(event) => setEditDetails({ ...editDetails, topic: event.target.value })}
                        />
                      </label>
                      <label className="room-edit-field">
                        <span>Language</span>
                        <select
                          value={editDetails.language}
                          onChange={(event) => setEditDetails({ ...editDetails, language: event.target.value })}
                        >
                          {languages.map((language) => <option key={language}>{language}</option>)}
                        </select>
                      </label>
                      <label className="room-edit-field">
                        <span>Level</span>
                        <select
                          value={editDetails.level}
                          onChange={(event) => setEditDetails({ ...editDetails, level: event.target.value })}
                        >
                          {levels.map((level) => <option key={level}>{level}</option>)}
                        </select>
                      </label>
                      <label className="room-edit-field">
                        <span>Mode</span>
                        <select
                          value={editDetails.mode}
                          onChange={(event) => setEditDetails({ ...editDetails, mode: event.target.value })}
                        >
                          {modes.map((modeOption) => (
                            <option key={modeOption} value={modeOption}>
                              {modeOption.charAt(0).toUpperCase() + modeOption.slice(1)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <div className="room-edit-actions">
                        <button className="room-action-button" type="submit" disabled={savingRoom}>
                          {savingRoom ? 'Saving...' : 'Save'}
                        </button>
                        <button
                          className="room-action-button"
                          type="button"
                          disabled={savingRoom}
                          onClick={() => {
                            setEditingRoomId(null)
                            setEditDetails(null)
                          }}
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  ) : (
                    <>
                      <div className="room-details">
                        <h3>{room.topic}</h3>
                        <p>{room.language} <span>·</span> {room.level}</p>
                      </div>
                      <span className={`mode-tag ${mode === 'solo' ? 'solo-tag' : mode === 'peer' ? 'peer-tag' : 'live-tag'}`}>{modeLabel}</span>
                      {mode === 'solo' && isOwner && (
                        <Link className="room-open-link" to={`/rooms/${room.id}`} aria-label={`Open ${room.topic} solo room`}>
                          Open <span aria-hidden="true">↗</span>
                        </Link>
                      )}
                      {mode === 'peer' && (
                        <Link className="room-open-link" to={`/peer/${room.id}`} aria-label={`Join ${room.topic} peer room`}>
                          Join <span aria-hidden="true">↗</span>
                        </Link>
                      )}
                      {mode === 'live' && (
                        <Link className="room-open-link" to={`/live/${room.id}`} aria-label={`Join ${room.topic} live room`}>
                          Join <span aria-hidden="true">↗</span>
                        </Link>
                      )}
                      {isOwner && (
                        <div className="room-owner-actions" role="group" aria-label={`Manage ${room.topic}`}>
                          <button
                            className="room-action-button"
                            type="button"
                            onClick={() => startEditing(room)}
                          >
                            Edit
                          </button>
                          <button
                            className="room-action-button room-delete-button"
                            type="button"
                            disabled={deletingRoomId === room.id}
                            onClick={() => handleDelete(room)}
                          >
                            {deletingRoomId === room.id ? 'Deleting...' : 'Delete'}
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </li>
              )
            })}
          </ul>
        )}

        <div className="rooms-note">
          <span className="note-mark" aria-hidden="true">i</span>
          <p>Rooms are visible to signed-in users. Only their owners can edit or delete them; session summaries remain private.</p>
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