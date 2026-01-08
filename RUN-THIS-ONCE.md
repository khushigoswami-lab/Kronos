# One-Time Fix - Run This Command

You only need to enter your SSH password **ONCE** for this entire process.

## Option 1: Using Git Bash (Recommended)

Open **Git Bash** and copy-paste this single command:

```bash
ssh-copy-id -i ~/.ssh/id_rsa.pub administrator@192.168.2.25 && ssh administrator@192.168.2.25 "cd /opt/bni-tlr && docker-compose exec -T db psql -U postgres -d bni_tlr -c \"ALTER USER bni_user WITH PASSWORD 'c101639e3fc5c21bb87562602c21814e9376a2023b226af76711561dcd3eda2a';\" && docker-compose restart app && sleep 5 && docker-compose exec -T db psql -U bni_user -d bni_tlr -c 'SELECT email, role, \\\"firstName\\\", \\\"lastName\\\" FROM \\\"User\\\" ORDER BY role;'" && cd /d/Projects/GoGreen && npx playwright test tests/test-prod-login.spec.ts --headed && echo "" && echo "=== CREDENTIALS ===" && echo "Admin: admin@bni-tlr.com / Admin@123"
```

**What this does:**
1. Sets up SSH key (password required once)
2. Fixes database authentication
3. Restarts app
4. Lists all user accounts
5. Tests admin login with Playwright
6. Shows credentials

## Option 2: Step by Step

If the above doesn't work, run these three commands:

### 1. Setup SSH Key (enter password when prompted)
```bash
ssh-copy-id -i ~/.ssh/id_rsa.pub administrator@192.168.2.25
```

### 2. Fix Database & Get Users (no password needed after step 1)
```bash
ssh administrator@192.168.2.25 "cd /opt/bni-tlr && docker-compose exec -T db psql -U postgres -d bni_tlr -c \"ALTER USER bni_user WITH PASSWORD 'c101639e3fc5c21bb87562602c21814e9376a2023b226af76711561dcd3eda2a';\" && docker-compose restart app && sleep 5 && docker-compose exec -T db psql -U bni_user -d bni_tlr -c 'SELECT email, role, \\\"firstName\\\", \\\"lastName\\\" FROM \\\"User\\\" ORDER BY role;'"
```

### 3. Test Login
```bash
cd /d/Projects/GoGreen && npx playwright test tests/test-prod-login.spec.ts --headed
```

## After Running

The test will show if login works. If successful, I'll provide both credentials:
- **Admin** account
- **Chapter Admin** account (from the database query results)

## Future Sessions

After running this once, all future SSH connections will be passwordless, and I can run fixes/tests automatically without your input.
