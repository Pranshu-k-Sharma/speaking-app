import { useRef, useState } from 'react'
import { DEFAULT_PROFILE, normalizeProfile } from '../services/profileService.js'

const AVATAR_CATALOG = [
  { key: 'av01', age: 'teen', presentation: 'androgynous', skin: '#f4d2b8', hair: '#382d2a', hairStyle: 'wavy', shirt: '#6786a8', background: '#dce9f2' },
  { key: 'av02', age: 'adult', presentation: 'feminine', skin: '#e9bd9b', hair: '#4b3027', hairStyle: 'bob', shirt: '#a66f86', background: '#f0dce7', accessories: ['earrings'] },
  { key: 'av03', age: 'adult', presentation: 'masculine', skin: '#c88d68', hair: '#282b30', hairStyle: 'short', shirt: '#477c78', background: '#dcece8', facialHair: 'stubble' },
  { key: 'av04', age: 'older', presentation: 'feminine', skin: '#f0c8aa', hair: '#aaa6a0', hairStyle: 'long', shirt: '#8b79a5', background: '#e9e3f2', accessories: ['glasses'] },
  { key: 'av05', age: 'teen', presentation: 'masculine', skin: '#754a36', hair: '#282320', hairStyle: 'afro', shirt: '#c26f58', background: '#f5e1d7' },
  { key: 'av06', age: 'adult', presentation: 'androgynous', skin: '#9b6248', hair: '#251f20', hairStyle: 'braids', shirt: '#568577', background: '#dcebe5', accessories: ['earrings'] },
  { key: 'av07', age: 'older', presentation: 'masculine', skin: '#c18b68', hair: '#aaa7a1', hairStyle: 'curly', shirt: '#627b9a', background: '#dfe7ef', accessories: ['glasses'], facialHair: 'beard' },
  { key: 'av08', age: 'adult', presentation: 'feminine', skin: '#d7a47e', hair: '#302827', hairStyle: 'covered', shirt: '#8c6c9e', background: '#ebe2f1', accessoryColor: '#7187a0', accessories: ['headscarf'] },
  { key: 'av09', age: 'teen', presentation: 'feminine', skin: '#d89f79', hair: '#4c3025', hairStyle: 'curly', shirt: '#d37c68', background: '#f5e4d7' },
  { key: 'av10', age: 'adult', presentation: 'masculine', skin: '#633f31', hair: '#211e20', hairStyle: 'shaved', shirt: '#5780a0', background: '#dce9f0', facialHair: 'beard' },
  { key: 'av11', age: 'adult', presentation: 'androgynous', skin: '#bd815d', hair: '#342725', hairStyle: 'locs', shirt: '#bb8052', background: '#f1e5d6', accessories: ['earrings'] },
  { key: 'av12', age: 'older', presentation: 'feminine', skin: '#e4b996', hair: '#b7b2aa', hairStyle: 'bob', shirt: '#6f8e71', background: '#e4eee0', accessories: ['glasses'] },
  { key: 'av13', age: 'teen', presentation: 'androgynous', skin: '#583a2e', hair: '#201c1b', hairStyle: 'short', shirt: '#b36d75', background: '#f0dfe4' },
  { key: 'av14', age: 'adult', presentation: 'feminine', skin: '#754831', hair: '#1e1b1b', hairStyle: 'bun', shirt: '#b98549', background: '#f3e8d6', accessories: ['earrings'] },
  { key: 'av15', age: 'adult', presentation: 'masculine', skin: '#d4a17c', hair: '#43312a', hairStyle: 'ponytail', shirt: '#58827d', background: '#dcebe8' },
  { key: 'av16', age: 'older', presentation: 'androgynous', skin: '#a86e50', hair: '#aaa8a1', hairStyle: 'shaved', shirt: '#9a7187', background: '#eee1e9', accessories: ['glasses'] },
  { key: 'av17', age: 'adult', presentation: 'feminine', skin: '#edc8aa', hair: '#9a5837', hairStyle: 'long', shirt: '#6686a4', background: '#dfeaf1', accessories: ['earrings'] },
  { key: 'av18', age: 'teen', presentation: 'masculine', skin: '#bd805e', hair: '#392721', hairStyle: 'curly', shirt: '#688861', background: '#e2eddc' },
  { key: 'av19', age: 'adult', presentation: 'masculine', skin: '#4f342b', hair: '#211c1c', hairStyle: 'short', shirt: '#b46e4f', background: '#f1e2d6', facialHair: 'mustache' },
  { key: 'av20', age: 'older', presentation: 'feminine', skin: '#9a6348', hair: '#8b8885', hairStyle: 'covered', shirt: '#59778e', background: '#dfe8ee', accessoryColor: '#647a66', accessories: ['headscarf', 'glasses'] },
  { key: 'av21', age: 'adult', presentation: 'androgynous', skin: '#efc9aa', hair: '#5c4638', hairStyle: 'wavy', shirt: '#a3769c', background: '#eee3f0', accessories: ['cap'] },
  { key: 'av22', age: 'teen', presentation: 'feminine', skin: '#c18a65', hair: '#2c211e', hairStyle: 'braids', shirt: '#51817a', background: '#dcece6', accessories: ['earrings'] },
  { key: 'av23', age: 'older', presentation: 'masculine', skin: '#d9ac8b', hair: '#aaa6a0', hairStyle: 'wavy', shirt: '#b27a57', background: '#f0e2d7', accessories: ['glasses'], facialHair: 'mustache' },
  { key: 'av24', age: 'adult', presentation: 'feminine', skin: '#432d28', hair: '#211b1b', hairStyle: 'afro', shirt: '#9c6788', background: '#eee1eb', accessories: ['earrings'] },
  { key: 'av25', kind: 'animal', animal: 'cat', fur: '#e9aa77', accent: '#fff0d9', shirt: '#688b85', background: '#e0eee8' },
  { key: 'av26', kind: 'animal', animal: 'fox', fur: '#cf704d', accent: '#fff0d9', shirt: '#758aa7', background: '#e4e9f1' },
  { key: 'av27', kind: 'animal', animal: 'owl', fur: '#8b6a51', accent: '#f7e6bd', shirt: '#8c719c', background: '#eee4f0' },
  { key: 'av28', kind: 'abstract', fur: '#6d99a2', accent: '#f0ce7d', shirt: '#7a8d69', background: '#e5eee0' },
]

const legacyPalette = [
  ['sunrise', '#e9b18a', '#4b332e', '#587d66', '#f5c780', 'wavy'],
  ['orbit', '#d99f79', '#344456', '#785ca6', '#a9d8e6', 'short'],
  ['sprout', '#c98462', '#563f32', '#4a8765', '#b9dba3', 'curly'],
  ['comet', '#e8b99a', '#3c354f', '#5673a1', '#d3c3ed', 'bob'],
  ['wave', '#d79c79', '#303c46', '#357c81', '#a8d7ce', 'long'],
  ['ember', '#efc39e', '#49312e', '#9c5844', '#f2b49d', 'afro'],
  ['cloud', '#bd815f', '#393b51', '#647f9a', '#c5d5e8', 'short'],
  ['leaf', '#e1ae8d', '#3d4937', '#557456', '#c5dfb1', 'braids'],
  ['moon', '#d89e7a', '#38344c', '#706797', '#c5c6e8', 'bun'],
  ['spark', '#e9b28a', '#553d37', '#64749b', '#f3d09b', 'wavy'],
  ['tide', '#c88d6d', '#39414a', '#427986', '#a9d2dd', 'curly'],
  ['bloom', '#e9b994', '#4b3948', '#9b5b79', '#e7bdd2', 'long'],
].map(([key, skin, hair, shirt, background, hairStyle]) => ({
  key,
  kind: 'human',
  age: 'adult',
  presentation: 'androgynous',
  skin,
  hair,
  hairStyle,
  shirt,
  background,
}))

const avatarByKey = Object.fromEntries([...AVATAR_CATALOG, ...legacyPalette].map((avatar) => [avatar.key, avatar]))
const curlPositions = [
  [31, 31], [40, 23], [51, 21], [62, 27], [69, 37],
  [29, 42], [67, 45], [35, 18], [57, 17],
]

function ProfileAvatar({ profile, className = '' }) {
  const normalized = normalizeProfile(profile || DEFAULT_PROFILE)
  const avatar = avatarByKey[normalized.avatar_key] || avatarByKey.sunrise
  const accessories = avatar.accessories || []
  const curly = ['curly', 'afro'].includes(avatar.hairStyle)

  return (
    <svg
      className={`profile-avatar${className ? ` ${className}` : ''}`}
      viewBox="0 0 96 96"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="48" cy="48" r="48" fill={avatar.background} />
      {avatar.kind === 'animal' ? (
        <>
          <path d="M13 96c3-18 15-27 35-27s32 9 35 27H13Z" fill={avatar.shirt} />
          {avatar.animal === 'cat' && (
            <path d="m25 39 2-23 18 15h7l18-15 2 23v12c0 17-11 27-23 27S26 68 26 51V39Z" fill={avatar.fur} />
          )}
          {avatar.animal === 'fox' && (
            <>
              <path d="m24 43-5-29 26 21h10l22-21-5 29v10c0 16-10 26-24 26S24 69 24 53V43Z" fill={avatar.fur} />
              <path d="m24 23 16 13-13 3Zm48 0L56 36l13 3Z" fill={avatar.accent} />
            </>
          )}
          {avatar.animal === 'owl' && (
            <>
              <path d="m27 37 2-18 13 12h12l13-12 2 18v15c0 17-9 27-21 27S27 69 27 52V37Z" fill={avatar.fur} />
              <path d="M28 34 31 16l14 14m23 4-3-18-14 14" stroke={avatar.accent} strokeWidth="5" strokeLinecap="round" />
            </>
          )}
          <ellipse cx="39" cy="49" rx="8" ry="10" fill={avatar.accent} />
          <ellipse cx="57" cy="49" rx="8" ry="10" fill={avatar.accent} />
          <circle cx="40" cy="50" r="3" fill="#332c2a" />
          <circle cx="56" cy="50" r="3" fill="#332c2a" />
          <path d="m44 61 4 4 4-4" fill="#d77d59" />
          {avatar.animal !== 'owl' && (
            <path d="M30 61 14 57m16 10-17 1m53-7 16-4M66 67l17 1" stroke={avatar.accent} strokeWidth="2" strokeLinecap="round" />
          )}
        </>
      ) : avatar.kind === 'abstract' ? (
        <>
          <path d="M15 96c3-18 15-27 33-27s30 9 33 27H15Z" fill={avatar.shirt} />
          <path d="M48 13c6 8 18 9 24 17 8 10 5 25 0 35-6 10-15 15-24 15S30 75 24 65c-5-10-8-25 0-35 6-8 18-9 24-17Z" fill={avatar.fur} />
          <circle cx="38" cy="48" r="4" fill="#344044" />
          <circle cx="58" cy="48" r="4" fill="#344044" />
          <path d="M39 62c5 4 11 4 18 0" stroke={avatar.accent} strokeWidth="4" strokeLinecap="round" />
          <path d="m30 30 5-7m31 7-5-7m-13-3v-8" stroke={avatar.accent} strokeWidth="4" strokeLinecap="round" />
        </>
      ) : (
        <>
          <path d="M12 96c3-18 15-27 36-27s33 9 36 27H12Z" fill={avatar.shirt} />
          <path d="M40 66h16v13H40z" fill={avatar.skin} />
          {(avatar.hairStyle === 'long' || avatar.hairStyle === 'bob' || avatar.hairStyle === 'braids' || avatar.hairStyle === 'locs' || avatar.hairStyle === 'ponytail') && (
            <path d="M25 40c0-19 8-29 23-29s23 10 23 29v30c-7 8-14 11-23 11S32 78 25 70V40Z" fill={avatar.hair} />
          )}
          {avatar.hairStyle === 'ponytail' && <path d="M66 27c12 7 11 22 5 36l-7-4 3-24Z" fill={avatar.hair} />}
          {avatar.hairStyle === 'bun' && <circle cx="49" cy="17" r="10" fill={avatar.hair} />}
          {curly && (
            <g fill={avatar.hair}>
              {curlPositions.map(([cx, cy]) => <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="9" />)}
            </g>
          )}
          {avatar.hairStyle === 'covered' && (
            <path
              d="M25 46c0-23 9-35 23-35s23 12 23 35l12 30-13 7-8-20H34l-8 20-13-7 12-30Z"
              fill={avatar.accessoryColor || '#7187a0'}
            />
          )}
          {avatar.hairStyle === 'shaved' && <path d="M29 39c0-15 7-24 19-24s19 9 19 24" stroke={avatar.hair} strokeWidth="5" />}
          <path d="M29 39c0-14 7-22 19-22s19 8 19 22v18c0 13-8 21-19 21S29 70 29 57V39Z" fill={avatar.skin} />
          {avatar.hairStyle !== 'covered' && avatar.hairStyle !== 'shaved' && avatar.hairStyle !== 'afro' && (
            <path
              d={avatar.hairStyle === 'bob'
                ? 'M27 44c-2-22 7-33 21-33s23 12 21 33l-8-9-3-11c-8 8-18 12-31 12v8Z'
                : avatar.hairStyle === 'wavy'
                  ? 'M28 43c-2-21 7-32 21-32s23 11 20 32l-7-7-5-10-6 8-8-8-5 10-10 7Z'
                  : 'M28 43c-1-20 7-31 20-31s21 11 20 31l-8-7-3-12c-8 9-17 12-29 12v7Z'}
              fill={avatar.hair}
            />
          )}
          {avatar.hairStyle === 'braids' && (
            <g stroke={avatar.hair} strokeWidth="5" strokeLinecap="round">
              <path d="M31 39v29m8-31v36m26-34v29m-8-31v36" />
            </g>
          )}
          {avatar.hairStyle === 'locs' && (
            <g stroke={avatar.hair} strokeWidth="5" strokeLinecap="round">
              <path d="M31 33v30m8-32v39m26-37v30m-8-32v39" />
            </g>
          )}
          {avatar.hairStyle === 'afro' && <path d="M28 44c-2-19 7-31 20-31s22 12 20 31" fill={avatar.hair} />}
          <path d="M38 51h1m18 0h1" stroke="#382f31" strokeWidth={avatar.age === 'teen' ? '3.5' : '3'} strokeLinecap="round" />
          <path d={avatar.presentation === 'feminine' ? 'M43 63c3 2 7 2 10 0' : 'M42 63c4 3 8 3 12 0'} stroke="#9e554d" strokeWidth="2.5" strokeLinecap="round" />
          {avatar.age === 'teen' && <circle cx="35" cy="59" r="3" fill="#df9684" opacity=".4" />}
          {avatar.age === 'older' && (
            <g stroke="#9d7567" strokeWidth="1.5" strokeLinecap="round" opacity=".7">
              <path d="M33 57h4m22 0h4m-29 7 4 2m25-2-4 2m-11-3v2" />
            </g>
          )}
          {avatar.facialHair === 'mustache' && <path d="M39 59c3-3 6-3 9 0 3-3 6-3 9 0-1 5-6 6-9 3-3 3-8 2-9-3Z" fill={avatar.hair} />}
          {avatar.facialHair === 'stubble' && <path d="M34 65c4 11 24 11 28 0" stroke={avatar.hair} strokeWidth="3" strokeDasharray="1 4" strokeLinecap="round" />}
          {avatar.facialHair === 'beard' && <path d="M32 63c1 13 7 19 16 19s15-6 16-19l-8 3-8-2-8 2-8-3Z" fill={avatar.hair} />}
          {accessories.includes('glasses') && (
            <g stroke="#514b4c" strokeWidth="2.5" fill="none">
              <circle cx="40" cy="52" r="8" />
              <circle cx="57" cy="52" r="8" />
              <path d="M48 52h1m-17-1-5-2m36 2 5-2" />
            </g>
          )}
          {accessories.includes('cap') && (
            <g fill={avatar.accessoryColor || '#60788f'}>
              <path d="M28 35c1-16 8-24 20-24s19 8 20 24H28Z" />
              <path d="M27 34c14-5 28-5 43 0 7 2 10 6 8 9-15-4-31-5-49-2-6 1-8-4-2-7Z" />
            </g>
          )}
          {accessories.includes('earrings') && (
            <g fill="#e7c56e">
              <circle cx="27" cy="60" r="2.5" />
              <circle cx="69" cy="60" r="2.5" />
            </g>
          )}
        </>
      )}
    </svg>
  )
}

export function AvatarPicker({ selectedKey, username, onSelect }) {
  const [focusedAvatarKey, setFocusedAvatarKey] = useState(
    AVATAR_CATALOG.some((avatar) => avatar.key === selectedKey)
      ? selectedKey
      : AVATAR_CATALOG[0].key,
  )
  const avatarButtons = useRef([])

  function moveAvatarFocus(event, index) {
    const directions = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End']
    if (!directions.includes(event.key)) return

    event.preventDefault()
    const columns = window.getComputedStyle(event.currentTarget.parentElement).gridTemplateColumns.split(' ').length
    let targetIndex = index

    if (event.key === 'ArrowLeft') targetIndex = (index + AVATAR_CATALOG.length - 1) % AVATAR_CATALOG.length
    if (event.key === 'ArrowRight') targetIndex = (index + 1) % AVATAR_CATALOG.length
    if (event.key === 'ArrowUp') targetIndex = Math.max(0, index - columns)
    if (event.key === 'ArrowDown') targetIndex = Math.min(AVATAR_CATALOG.length - 1, index + columns)
    if (event.key === 'Home') targetIndex = 0
    if (event.key === 'End') targetIndex = AVATAR_CATALOG.length - 1

    avatarButtons.current[targetIndex]?.focus()
  }

  function chooseSurpriseAvatar() {
    const choices = AVATAR_CATALOG.filter((avatar) => avatar.key !== selectedKey)
    const surprise = choices[Math.floor(Math.random() * choices.length)]
    setFocusedAvatarKey(surprise.key)
    onSelect(surprise.key)
  }

  return (
    <fieldset className="avatar-picker">
      <legend>Choose an avatar</legend>
      <div className="avatar-picker-actions">
        <span className="profile-help">Pick one of 28 illustrations</span>
        <button className="avatar-surprise-button" type="button" onClick={chooseSurpriseAvatar}>Surprise me</button>
      </div>
      <div className="avatar-grid" role="group" aria-label="Avatar choices">
        {AVATAR_CATALOG.map((avatar, index) => (
          <button
            className={`avatar-choice${selectedKey === avatar.key ? ' avatar-choice-selected' : ''}`}
            type="button"
            key={avatar.key}
            ref={(element) => { avatarButtons.current[index] = element }}
            tabIndex={focusedAvatarKey === avatar.key ? 0 : -1}
            aria-label={`Avatar ${index + 1}`}
            aria-pressed={selectedKey === avatar.key}
            onFocus={() => setFocusedAvatarKey(avatar.key)}
            onKeyDown={(event) => moveAvatarFocus(event, index)}
            onClick={() => onSelect(avatar.key)}
          >
            <ProfileAvatar profile={{ username, avatar_key: avatar.key }} />
          </button>
        ))}
      </div>
    </fieldset>
  )
}

export default ProfileAvatar
