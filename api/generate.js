// This is our new "serverless function"
// It runs on Vercel's servers, not in the user's browser.
// API_URL_BASE should be the target API endpoint
const API_URL_BASE = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-09-2025:streamGenerateContent?alt=sse';

export const config = {
  runtime: 'edge', // Use Vercel's fast "Edge" runtime
};

export default async function (request) {
  // 1. Get the chat history from the user's request
  const incomingData = await request.json();

  // 2. Get the *secret* API key from Vercel's Environment Variables
  // This is the most important part. The key is NOT in our code.
  const API_KEY = process.env.GEMINI_API_KEY;

  if (!API_KEY) {
    return new Response(JSON.stringify({ error: 'API key not configured' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  // 3. Make the *real* API call to Google, using the secret key
  const response = await fetch(`${API_URL_BASE}&key=${API_KEY}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(incomingData), // Pass along the user's chat history
  });

  // 4. Check for errors from Google's side
  if (!response.ok) {
    const errorBody = await response.json();
    console.error('Google API Error:', errorBody);
    return new Response(JSON.stringify(errorBody), {
      status: response.status,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  // 5. This is the magic: We return Google's response *directly* to the browser.
  // This passes the stream through our server.
  return new Response(response.body, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
    },
  });
}