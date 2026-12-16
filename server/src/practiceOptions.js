const supportedLanguages = new Set(['English', 'Hindi', 'Spanish']);
const supportedLevels = new Set(['Beginner', 'Intermediate', 'Advanced']);
const supportedScenarios = new Set([
  'free_chat',
  'restaurant',
  'job_interview',
  'airport_travel',
  'shopping',
  'doctor_visit',
]);
const supportedPersonas = new Set(['friendly_friend', 'strict_teacher', 'interviewer']);

module.exports = { supportedLanguages, supportedLevels, supportedScenarios, supportedPersonas };
