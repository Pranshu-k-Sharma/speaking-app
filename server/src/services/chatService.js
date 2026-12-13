const { GoogleGenAI } = require('@google/genai');

const model = 'gemini-3.8-flash';

function createClient() {
  return new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
}

async function createChatReply({ transcript, history, language, level }) {
  const contents = history.flatMap(({ user, assistant }) => [
    { role: 'user', parts: [{ text: user }] },
    { role: 'model', parts: [{ text: assistant }] },
  ]);
  contents.push({ role: 'user', parts: [{ text: transcript }] });

  const response = await createClient().models.generateContent({
    model,
    contents,
    config: {
      systemInstruction: `You are a friendly speaking partner. Reply in ${language}, using vocabulary and complexity appropriate for a ${level} learner. Keep replies to 1-3 short sentences, ask one follow-up question per turn, and do not lecture. Corrections should be saved for end-of-session feedback; do not correct the learner during the conversation.`,
      maxOutputTokens: 120,
    },
  });

  const reply = response.text?.trim();
  if (!reply) {
    throw new Error('The model returned an empty reply.');
  }

  return reply;
}

async function createGrammarFeedback({ transcript, language }) {
  const response = await createClient().models.generateContent({
    model,
    contents: transcript,
    config: {
      systemInstruction: `Review this ${language} speech transcript for clear grammar mistakes only. Ignore filler words and likely speech-recognition artifacts. Do not invent mistakes. Return an empty mistakes array when there are no clear errors. Keep explanations brief and learner-friendly.`,
      maxOutputTokens: 350,
      responseMimeType: 'application/json',
      responseJsonSchema: {
        type: 'object',
        properties: {
          mistakes: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                original: { type: 'string' },
                correction: { type: 'string' },
                explanation: { type: 'string' },
              },
              required: ['original', 'correction', 'explanation'],
            },
          },
        },
        required: ['mistakes'],
      },
    },
  });

  const feedback = JSON.parse(response.text || '');
  return feedback.mistakes;
}

module.exports = { createChatReply, createGrammarFeedback };