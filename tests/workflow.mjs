import assert from 'node:assert/strict';

export async function exercise(post, selection) {
  const form = new FormData();
  form.set('role', 'Go Engineer');
  form.set('githubUrl', 'fixture');
  form.set('ticket', selection.ticket);
  form.set('model', selection.model);
  const profile = await (await post('analyze', form)).json();
  assert.equal(profile.profile, 'Builds queues.');
  const turn = (messages, selected = selection) =>
    post('interview', {
      ...profile,
      selection: selected,
      context: { messages },
    });
  const user = (content) => ({ role: 'user', content });
  assert.equal((await turn([], null)).status, 401);
  assert.equal((await turn([], { ...selection, model: 'hidden' })).status, 409);
  const first = await (await turn([])).json();
  assert.equal(first.content, 'What did you build recently?');
  const history = [
    ...first.context.messages,
    { role: first.role, content: first.content },
    user('A queue'),
  ];
  assert.equal(
    (await (await turn(history)).json()).content,
    'How did you test that queue?'
  );
  const long = Array.from({ length: 20 }, () => user('word '.repeat(400)));
  const compact = await (await turn(long)).json();
  assert.ok(compact.compacted);
  assert.ok(compact.context.messages.length < long.length);
  assert.ok(compact.context.summary.includes('queues'));
  assert.equal((await turn([user('test-quota')])).status, 429);
  assert.equal((await turn([user('test-partial')])).status, 502);
  assert.equal((await turn([user('test-stream-limit')])).status, 429);
  assert.equal((await post('speech?mode=tts', { text: 'Hi' })).status, 401);
  const voice = await post('speech?mode=tts', {
    text: 'Welcome',
    ticket: selection.ticket,
  });
  assert.equal(voice.status, 200);
  assert.match(voice.headers.get('content-type'), /^audio\/pcm/);
  assert.match(voice.headers.get('cache-control'), /no-store/);
  assert.equal((await voice.arrayBuffer()).byteLength, 48000);
  const audio = new FormData();
  audio.set('file', new Blob(['fixture'], { type: 'audio/webm' }), 'clip.webm');
  audio.set('ticket', selection.ticket);
  const result = await post('speech?mode=stt', audio);
  assert.equal((await result.json()).transcript, 'I built a queue.');
}
