const { GoogleGenAI } = require('@google/genai');

const model = 'gemini-3.8-flash';

function createClient() {
  return new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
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

module.exports = { createGrammarFeedback };