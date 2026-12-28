// No app shell or third-party scripts on the callback. Only the initiating
// tab has the matching transaction and can finish the exchange.
export function GET() {
  return new Response(
    `<!doctype html><title>ChatGPT sign-in</title>
<p>Return to the original tab to finish signing in.</p>
<script>
const result = Object.fromEntries(new URLSearchParams(location.search));
history.replaceState(null, "", location.pathname);
if (result.state) {
  const channel = new BroadcastChannel("chatgpt-" + result.state);
  channel.postMessage(result);
  channel.close();
  window.close();
}
</script>`,
    {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy':
          "default-src 'none'; script-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
      },
    }
  );
}
