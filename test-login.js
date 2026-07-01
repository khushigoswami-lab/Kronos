const http = require('http');
const { URLSearchParams } = require('url');

async function request(options, body) {
  return new Promise((resolve, reject) => {
    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: data }));
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

async function main() {
  // Step 1: Get CSRF token + cookies
  const csrf = await request({ hostname: 'localhost', port: 3000, path: '/api/auth/csrf', method: 'GET' });
  const csrfData = JSON.parse(csrf.body);
  const csrfToken = csrfData.csrfToken;
  const cookies = csrf.headers['set-cookie'] || [];
  console.log('1. CSRF token:', csrfToken.substring(0, 20) + '...');

  // Step 2: Sign in
  const body = new URLSearchParams({
    email: 'admin@bni-tlr.com',
    password: 'Admin123!',
    csrfToken: csrfToken,
    callbackUrl: 'http://localhost:3000/traffic-lights',
    json: 'true'
  }).toString();

  const cookieHeader = cookies.map(c => c.split(';')[0]).join('; ');
  const signin = await request({
    hostname: 'localhost',
    port: 3000,
    path: '/api/auth/callback/credentials',
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Content-Length': Buffer.byteLength(body),
      'Cookie': cookieHeader
    }
  }, body);

  console.log('2. Sign-in status:', signin.status);
  console.log('3. Sign-in response (first 300 chars):', signin.body.substring(0, 300));
  console.log('4. Set-Cookie:', signin.headers['set-cookie'] ? 'YES (session cookie set)' : 'NO');

  if (signin.headers['set-cookie']) {
    const sessionCookie = signin.headers['set-cookie'].find(c => c.includes('session-token'));
    console.log('5. Session token cookie:', sessionCookie ? 'FOUND' : 'NOT FOUND');
  }
}

main().catch(e => { console.error('Error:', e.message); process.exit(1); });
