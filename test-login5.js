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
  // Step 1: Get CSRF token + full cookie
  const csrf = await request({ hostname: 'localhost', port: 3000, path: '/api/auth/csrf', method: 'GET' });
  const csrfData = JSON.parse(csrf.body);
  const csrfToken = csrfData.csrfToken;
  const rawCookies = csrf.headers['set-cookie'] || [];

  console.log('CSRF API response:', csrf.body);
  console.log('\nAll raw Set-Cookie headers:');
  rawCookies.forEach(c => console.log(' -', c));

  // Build cookie header preserving full values
  const cookieHeader = rawCookies.map(c => c.split(';')[0]).join('; ');
  console.log('\nCookie header to send:', cookieHeader);

  // Try: form-encoded POST to /api/auth/signin/credentials (like v5 browser form submit)
  const formBody = new URLSearchParams({
    email: 'admin@bni-tlr.com',
    password: 'Admin123!',
    csrfToken: csrfToken,
    callbackUrl: 'http://localhost:3000/traffic-lights',
  }).toString();

  const r = await request({
    hostname: 'localhost', port: 3000,
    path: '/api/auth/signin/credentials',
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Content-Length': Buffer.byteLength(formBody),
      'Cookie': cookieHeader,
    }
  }, formBody);

  console.log('\n=== Form POST to /signin/credentials ===');
  console.log('Status:', r.status);
  console.log('Location:', r.headers['location']);
  console.log('Body:', r.body.substring(0, 200));
  console.log('Cookies set:', (r.headers['set-cookie'] || []).map(c => c.split(';')[0]).join(', '));
}

main().catch(e => { console.error('Error:', e.message); process.exit(1); });
