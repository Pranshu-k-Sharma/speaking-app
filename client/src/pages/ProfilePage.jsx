import { useState } from 'react'
import ProfileAvatar, { AvatarPicker } from '../components/ProfileAvatar.jsx'
import { validateUsername } from '../services/profileService.js'

function ProfilePage({ profile, profileLoadError, onSaveProfile }) {
  const [username, setUsername] = useState(profile.username)
  const [avatarKey, setAvatarKey] = useState(profile.avatar_key)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [saved, setSaved] = useState(false)
  const usernameError = validateUsername(username)
  const hasChanges = username !== profile.username || avatarKey !== profile.avatar_key

  async function handleSubmit(event) {
    event.preventDefault()
    if (usernameError) return

    setSaving(true)
    setSaveError('')
    setSaved(false)
    try {
      await onSaveProfile({ username, avatar_key: avatarKey })
      setSaved(true)
    } catch (error) {
      setSaveError(error.message || 'Could not save your profile. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="profile-panel" aria-labelledby="profile-title">
      <p className="eyebrow">YOUR ACCOUNT</p>
      <h1 id="profile-title">Profile</h1>
      <p className="intro-copy">Choose how other speakers see you in rooms.</p>
      <form className="profile-form" onSubmit={handleSubmit}>
        {profileLoadError && <p className="profile-error" role="alert">{profileLoadError}</p>}
        <div className="profile-identity-row">
          <label className="profile-field" htmlFor="profile-username">
            <span>Username</span>
            <input
              id="profile-username"
              autoComplete="nickname"
              value={username}
              maxLength={20}
              aria-invalid={Boolean(usernameError)}
              aria-describedby="username-help username-error"
              onChange={(event) => {
                setUsername(event.target.value)
                setSaved(false)
                setSaveError('')
              }}
            />
          </label>
          <div className="profile-live-preview" aria-label="Avatar preview">
            <ProfileAvatar profile={{ username, avatar_key: avatarKey }} className="profile-preview-avatar" />
          </div>
        </div>
        <small id="username-help" className="profile-help">
          3-20 characters; letters, numbers, and underscores. Availability is checked when you save.
        </small>
        <small id="username-error" className={usernameError ? 'profile-error' : 'profile-help'} aria-live="polite">
          {usernameError}
        </small>

        <AvatarPicker
          selectedKey={avatarKey}
          username={username}
          onSelect={(key) => {
            setAvatarKey(key)
            setSaved(false)
            setSaveError('')
          }}
        />

        {saveError && <p className="profile-error" role="alert">{saveError}</p>}
        {saved && <p className="profile-success" role="status">Profile saved.</p>}
        <button className="profile-save-button" type="submit" disabled={saving || Boolean(usernameError) || !hasChanges}>
          {saving ? 'Saving...' : 'Save'}
        </button>
      </form>
    </section>
  )
}

export default ProfilePage
