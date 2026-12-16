const fillerPatterns = {
  English: [
    { phrase: 'um', pattern: /\bum\b/gi },
    { phrase: 'uh', pattern: /\buh\b/gi },
    { phrase: 'erm', pattern: /\berm\b/gi },
    { phrase: 'you know', pattern: /\byou know\b/gi },
    { phrase: 'I mean', pattern: /\bi mean\b/gi },
  ],
  Hindi: [
    { phrase: 'मतलब', pattern: /मतलब/gu },
    { phrase: 'उम्', pattern: /उम्/gu },
    { phrase: 'हम्म', pattern: /हम्म/gu },
  ],
  Spanish: [
    { phrase: 'eh', pattern: /\beh\b/gi },
    { phrase: 'este', pattern: /\beste\b/gi },
    { phrase: 'pues', pattern: /\bpues\b/gi },
    { phrase: 'o sea', pattern: /\bo sea\b/gi },
  ],
}

export function summarizeFillers(text, language) {
  return (fillerPatterns[language] || fillerPatterns.English)
    .map(({ phrase, pattern }) => ({ phrase, count: text.match(pattern)?.length || 0 }))
    .filter(({ count }) => count > 0)
}

export function formatDuration(seconds) {
  const minutes = Math.floor(seconds / 60)
  const remainingSeconds = seconds % 60
  return `${minutes}:${String(remainingSeconds).padStart(2, '0')}`
}
