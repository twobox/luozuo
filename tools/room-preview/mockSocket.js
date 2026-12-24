// Only the preview's Vite configuration resolves src/socket.js to this module.
// No network, real invitation token or real authentication is used.
export async function request(event) {
  if (event === 'room:invite') {
    return { invite: { token: 'preview-only-not-valid', expiresAt: Date.now() + 15 * 60_000 } };
  }
  throw new Error(`预览未实现请求：${event}`);
}
