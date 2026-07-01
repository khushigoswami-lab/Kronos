// Simulate exactly what next-auth/react signIn("credentials", { redirect: false }) does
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
  // Step 1: Get CSRF token + cookie (exactly like next-auth/react does)
  const csrf = await request({ hostname: 'localhost', port: 3000, path: '/api/auth/csrf', method: 'GET' });
  const csrfData = JSON.parse(csrf.body);
  const csrfToken = csrfData.csrfToken;
  const rawCookies = csrf.headers['set-cookie'] || [];
  const cookieHeader = rawCookies.map(c => c.split(';')[0]).join('; ');

  // Step 2: POST to callback/credentials with X-Auth-Return-Redirect: 1
  // This is what next-auth/react does when redirect: false is set
  const body = new URLSearchParams({
    email: 'admin@bni-tlr.com',
    password: 'Admin123!',
    csrfToken: csrfToken,
    callbackUrl: 'http://localhost:3000/traffic-lights',
  }).toString();

  console.log('Testing with X-Auth-Return-Redirect: 1 header...');
  const r = await request({
    hostname: 'localhost', port: 3000,
    path: '/api/auth/callback/credentials',
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Content-Length': Buffer.byteLength(body),
      'Cookie': cookieHeader,
      'X-Auth-Return-Redirect': '1',
    }
  }, body);

  console.log('Status:', r.status);
  console.log('Body:', r.body.substring(0, 400));
  console.log('Location:', r.headers['location']);
  console.log('Cookies:', (r.headers['set-cookie'] || []).map(c => c.split('=')[0]).join(', '));

  // Try wrong password to confirm it fails correctly
  console.log('\nTesting with WRONG password...');
  const body2 = new URLSearchParams({
    email: 'admin@bni-tlr.com',
    password: 'WrongPassword!',
    csrfToken: csrfToken,
    callbackUrl: 'http://localhost:3000/traffic-lights',
  }).toString();

  const r2 = await request({
    hostname: 'localhost', port: 3000,
    path: '/api/auth/callback/credentials',
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Content-Length': Buffer.byteLength(body2),
      'Cookie': cookieHeader,
      'X-Auth-Return-Redirect': '1',
    }
  }, body2);

  console.log('Status:', r2.status);
  console.log('Body:', r2.body.substring(0, 400));
}

main().catch(e => { console.error('Error:', e.message); process.exit(1); });
