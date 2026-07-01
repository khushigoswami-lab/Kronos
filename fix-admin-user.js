const { PrismaClient } = require('/app/node_modules/@prisma/client');
const bcrypt = require('/app/node_modules/bcrypt');
const prisma = new PrismaClient();

async function run() {
  // Step 1: Change BNI_WORKER email so it doesn't conflict
  await prisma.user.update({
    where: { id: 'BNI_WORKER' },
    data: { email: 'bni-worker@kronos.internal' }
  });
  console.log('1. BNI_WORKER email changed');

  // Step 2: Hash password for Admin123!
  const hash = await bcrypt.hash('Admin123!', 10);
  console.log('2. Hash generated, len:', hash.length);

  // Step 3: Update the UUID SUPER_ADMIN user
  const updated = await prisma.user.update({
    where: { id: '87f10dde-374f-448d-8b96-bca5451a2c37' },
    data: { email: 'admin@bni-tlr.com', passwordHash: hash }
  });
  console.log('3. UUID SUPER_ADMIN updated:', updated.email, '| role:', updated.role, '| status:', updated.status);

  await prisma.$disconnect();
}
run().catch(e => { console.error('ERROR:', e.message); process.exit(1); });
