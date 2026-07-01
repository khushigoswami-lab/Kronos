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
  const cookieHeader = cookies.map(c => c.split(';')[0]).join('; ');
  console.log('CSRF:', csrfToken.substring(0, 16) + '...');
  console.log('CSRF cookies:', cookies.map(c => c.split('=')[0]).join(', '));

  // Step 2: Sign in
  const body = new URLSearchParams({
    email: 'admin@bni-tlr.com',
    password: 'Admin123!',
    csrfToken: csrfToken,
    callbackUrl: 'http://localhost:3000/traffic-lights',
  }).toString();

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

  console.log('\n--- Sign-in result ---');
  console.log('Status:', signin.status);
  console.log('Location:', signin.headers['location']);
  console.log('All cookies:', (signin.headers['set-cookie'] || []).map(c => c.split('=')[0]).join(', '));
  console.log('Body:', signin.body.substring(0, 200));

  const isSuccess = signin.headers['location'] && !signin.headers['location'].includes('error');
  console.log('\nResult:', isSuccess ? 'SUCCESS (no error in redirect)' : 'FAILED (error in redirect or no location)');
}

main().catch(e => { console.error('Error:', e.message, e.stack); process.exit(1); });
