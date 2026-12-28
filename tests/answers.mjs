export function answer({ instructions, input }) {
  if (instructions.includes('candidate profile for a live')) {
    return JSON.stringify({
      candidateName: 'Test Developer',
      profile: 'Builds queues.',
    });
  }
  if (instructions.includes('Summarize interview'))
    return 'Earlier discussion about queues.';
  return input.length > 1
    ? 'How did you test that queue?'
    : 'What did you build recently?';
}
