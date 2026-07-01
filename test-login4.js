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
  // Step 1: Get CSRF token + cookie
  const csrf = await request({ hostname: 'localhost', port: 3000, path: '/api/auth/csrf', method: 'GET' });
  const csrfData = JSON.parse(csrf.body);
  const csrfToken = csrfData.csrfToken;
  const cookies = csrf.headers['set-cookie'] || [];
  const cookieHeader = cookies.map(c => c.split(';')[0]).join('; ');
  console.log('CSRF token obtained:', csrfToken.substring(0, 16) + '...');
  console.log('Cookies:', cookieHeader.substring(0, 80));

  // Step 2: POST to /api/auth/signin/credentials with CSRF in JSON body
  const jsonBody = JSON.stringify({
    email: 'admin@bni-tlr.com',
    password: 'Admin123!',
    csrfToken: csrfToken,
    callbackUrl: 'http://localhost:3000/traffic-lights',
    redirect: false
  });

  const r = await request({
    hostname: 'localhost', port: 3000,
    path: '/api/auth/signin/credentials',
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(jsonBody),
      'Cookie': cookieHeader,
    }
  }, jsonBody);

  console.log('\n=== Result ===');
  console.log('Status:', r.status);
  console.log('Location:', r.headers['location']);
  console.log('Body:', r.body.substring(0, 400));
  console.log('Cookies set:', (r.headers['set-cookie'] || []).map(c => c.split('=')[0]).join(', '));
}

main().catch(e => { console.error('Error:', e.message); process.exit(1); });
