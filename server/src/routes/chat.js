const express = require('express');
const { createChatReply, createGrammarFeedback } = require('../services/chatService');
const requireSupabaseAuth = require('../middleware/requireSupabaseAuth');
const { createAiRateLimiters } = require('../middleware/aiRateLimit');
const { supportedLanguages, supportedLevels } = require('../practiceOptions');

const router = express.Router();
const chatRateLimiters = createAiRateLimiters('chat');
const feedbackRateLimiters = createAiRateLimiters('feedback');

router.post(
  '/chat',
  chatRateLimiters.preAuthIp,
  requireSupabaseAuth,
  chatRateLimiters.user,
  chatRateLimiters.ip,
  async (req, res) => {
    const { transcript, history = [], language, level } = req.body || {};

    if (typeof transcript !== 'string' || !transcript.trim()) {
      return res.status(400).json({ error: 'A non-empty transcript is required.' });
    }

    if (transcript.length > 8000) {
      return res.status(413).json({ error: 'Transcript must be 8,000 characters or fewer.' });
    }

    if (!supportedLanguages.has(language)) {
      return res.status(400).json({ error: 'Language must be English, Hindi, or Spanish.' });
    }

    if (!supportedLevels.has(level)) {
      return res.status(400).json({ error: 'Level must be Beginner, Intermediate, or Advanced.' });
    }

    if (!Array.isArray(history)) {
      return res.status(400).json({ error: 'History must be an array of completed turns.' });
    }

    const recentHistory = history.slice(-10);
    if (recentHistory.some((turn) => (
      !turn
      || typeof turn.user !== 'string'
      || !turn.user.trim()
      || typeof turn.assistant !== 'string'
      || !turn.assistant.trim()
    ))) {
      return res.status(400).json({ error: 'Each history turn must include user and assistant messages.' });
    }

    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({ error: 'AI chat is not configured. Set GEMINI_API_KEY in server/.env.' });
    }

    try {
      const reply = await createChatReply({
        transcript: transcript.trim(),
        history: recentHistory,
        language,
        level,
      });
      return res.json({ reply });
    } catch (error) {
      console.error('Gemini chat request failed:', error.status || error.name || 'unknown error');
      return res.status(502).json({ error: 'The AI partner could not respond. Please try again.' });
    }
  },
);

router.post(
  '/feedback',
  feedbackRateLimiters.preAuthIp,
  requireSupabaseAuth,
  feedbackRateLimiters.user,
  feedbackRateLimiters.ip,
  async (req, res) => {
    const { transcript, language } = req.body || {};

    if (typeof transcript !== 'string' || !transcript.trim()) {
      return res.status(400).json({ error: 'A non-empty transcript is required.' });
    }

    if (transcript.length > 8000) {
      return res.status(413).json({ error: 'Transcript must be 8,000 characters or fewer.' });
    }

    if (!supportedLanguages.has(language)) {
      return res.status(400).json({ error: 'Language must be English, Hindi, or Spanish.' });
    }

    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({ error: 'AI feedback is not configured. Set GEMINI_API_KEY in server/.env.' });
    }

    try {
      const mistakes = await createGrammarFeedback({ transcript: transcript.trim(), language });
      return res.json({ mistakes });
    } catch (error) {
      console.error('Gemini feedback request failed:', error.status || error.name || 'unknown error');
      return res.status(502).json({ error: 'Grammar feedback could not be generated. Please try again.' });
    }
  },
);

module.exports = router;