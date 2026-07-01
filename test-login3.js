// Test the /api/auth/signin/credentials endpoint (NextAuth v5 style)
const http = require('http');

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
  // Step 1: Get CSRF token
  const csrf = await request({ hostname: 'localhost', port: 3000, path: '/api/auth/csrf', method: 'GET' });
  const csrfData = JSON.parse(csrf.body);
  const csrfToken = csrfData.csrfToken;
  const cookies = csrf.headers['set-cookie'] || [];
  const cookieHeader = cookies.map(c => c.split(';')[0]).join('; ');

  // Test /api/auth/signin/credentials with JSON body (NextAuth v5 style)
  const jsonBody = JSON.stringify({
    email: 'admin@bni-tlr.com',
    password: 'Admin123!',
    redirect: false,
    callbackUrl: 'http://localhost:3000/traffic-lights'
  });

  const r1 = await request({
    hostname: 'localhost', port: 3000,
    path: '/api/auth/signin/credentials',
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(jsonBody),
      'Cookie': cookieHeader,
      'X-Auth-Return-Redirect': '1',
      'X-CSRF-Token': csrfToken
    }
  }, jsonBody);

  console.log('=== /api/auth/signin/credentials (JSON) ===');
  console.log('Status:', r1.status);
  console.log('Location:', r1.headers['location']);
  console.log('Body:', r1.body.substring(0, 300));

  // Also test what happens when redirect: false is sent
  const r2 = await request({
    hostname: 'localhost', port: 3000,
    path: '/api/auth/session',
    method: 'GET',
    headers: { 'Cookie': cookieHeader }
  });
  console.log('\n=== /api/auth/session ===');
  console.log('Status:', r2.status);
  console.log('Body:', r2.body.substring(0, 200));
}

main().catch(e => { console.error('Error:', e.message); process.exit(1); });
