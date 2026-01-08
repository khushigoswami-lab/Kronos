# Deployment Plan: Hyper-V Ubuntu Desktop → Cloud Migration Path

---

## ⚠️ CURRENT STATUS (Updated: January 7, 2026)

**✅ SYSTEM IS NOW RUNNING WITH DOCKER COMPOSE** (Migrated from PM2)

**Current Production Configuration:**
- **Server IP**: 192.168.2.25
- **Username**: bni
- **App Location**: `~/bni-tlr`
- **Deployment Method**: Docker Compose
- **Containers Running**:
  - `bni-tlr-app-1` (Next.js application)
  - `bni-tlr-db-1` (PostgreSQL 15)
- **Environment File**: `~/bni-tlr/.env`
- **NEXTAUTH_URL**: `https://kronos.letsdoitsmartly.com` ✅ (Fixed Jan 7, 2026)
- **Cloudflare Tunnel**: Active → https://kronos.letsdoitsmartly.com
- **Database**: PostgreSQL in Docker container

**Quick Management Commands:**
```bash
# SSH to server
ssh bni@192.168.2.25

# View running containers
docker ps

# View logs
docker logs bni-tlr-app-1 --tail 50
docker logs bni-tlr-db-1 --tail 50

# Restart containers
cd ~/bni-tlr
docker compose down
docker compose up -d

# View container environment
docker exec bni-tlr-app-1 env | grep NEXTAUTH
```

---

## Your Configuration
- **Host**: Windows with Hyper-V
- **VM**: Ubuntu Desktop 22.04 LTS (GUI)
- **Resources**: 2 CPU, 4GB RAM (required for desktop)
- **Access**: Your own domain via Cloudflare Tunnel
- **Availability**: 24/7 (VM auto-starts with host)

---

## Phase 1: Hyper-V + Ubuntu Desktop Setup

### Part A: Enable Hyper-V on Windows

#### Step 1: Check Requirements
- Windows 10/11 Pro, Enterprise, or Education (not Home)
- 64-bit processor with SLAT
- At least 4GB RAM on host
- Virtualization enabled in BIOS

#### Step 2: Enable Hyper-V
```powershell
# Run PowerShell as Administrator
Enable-WindowsOptionalFeature -Online -FeatureName Microsoft-Hyper-V -All

# Or via GUI:
# Control Panel → Programs → Turn Windows features on/off → ✅ Hyper-V
```
**Restart required after enabling**

#### Step 3: Download Ubuntu Desktop
1. Go to https://ubuntu.com/download/desktop
2. Download "Ubuntu 22.04.x LTS"
3. Save the .iso file (e.g., `ubuntu-22.04.4-desktop-amd64.iso`)

---

### Part B: Create Ubuntu VM in Hyper-V

#### Step 1: Open Hyper-V Manager
- Press `Win + S` → Search "Hyper-V Manager" → Open

#### Step 2: Create Virtual Switch (Network)
1. Right panel → "Virtual Switch Manager"
2. Select "External" → "Create Virtual Switch"
3. Name: `External-Switch`
4. Select your network adapter → Apply → OK

#### Step 3: Create New VM
1. Right panel → "New" → "Virtual Machine"
2. **Name**: `bni-tlr-server`
3. **Generation**: Generation 2
4. **Memory**: 4096 MB (4GB required for desktop GUI)
   - Check "Use Dynamic Memory" for flexibility (4GB-8GB range)
5. **Network**: Select `External-Switch`
6. **Hard Disk**: Create virtual hard disk
   - Size: 50 GB (desktop needs more space)
7. **Installation**: Select the Ubuntu Desktop ISO you downloaded
8. Finish

#### Step 4: Configure VM Settings
1. Right-click VM → Settings
2. **Security**: Uncheck "Enable Secure Boot" (required for Ubuntu)
3. **Processor**: 2 virtual processors
4. **Automatic Start Action**: "Always start this virtual machine automatically"
5. **Automatic Stop Action**: "Shut down the guest operating system"
6. Apply → OK

#### Step 5: Install Ubuntu Desktop
1. Right-click VM → "Connect" → "Start"
2. At boot menu, select "Try or Install Ubuntu"
3. Follow the graphical installer:
   - **Welcome**: Select language → "Install Ubuntu"
   - **Keyboard**: Select your keyboard layout
   - **Updates**: Select "Normal installation" + check "Install third-party software"
   - **Installation type**: "Erase disk and install Ubuntu" → "Install Now"
   - **Time zone**: Select your location
   - **Who are you?**:
     - Your name: `BNI Admin`
     - Computer name: `bni-server`
     - Username: `bni`
     - Password: `Support_1123`
     - Select "Require my password to log in"
4. Wait for installation to complete (~10-15 minutes)
5. Click "Restart Now"
6. Press Enter when prompted to remove installation medium
7. After reboot, remove ISO: VM Settings → DVD Drive → None
8. Login to the Ubuntu desktop with your credentials

#### Step 6: Get VM IP Address & Enable SSH
1. Open Terminal (click Activities → search "Terminal" or press `Ctrl+Alt+T`)
2. Get your IP address:
```bash
ip addr show
# Look for inet under eth0 or enp0s*, e.g., 192.168.1.100
```
3. Install OpenSSH server (not installed by default on Desktop):
```bash
sudo apt update
sudo apt install -y openssh-server
sudo systemctl enable ssh
sudo systemctl start ssh
```
**Note the IP** - you can now SSH from Windows, or work directly in the Ubuntu desktop.

---

### Part C: Setup Ubuntu Desktop for BNI TLR

#### Step 1: Open Terminal (Two Options)

**Option A: Work directly in Ubuntu Desktop**
- Click "Activities" (top-left) → Search "Terminal" → Open
- Or press `Ctrl + Alt + T`

**Option B: SSH from Windows** (if you prefer)
```powershell
ssh bni@192.168.1.100
# Enter password when prompted
```

#### Step 2: Update System
```bash
sudo apt update && sudo apt upgrade -y
```

#### Step 2.5: (Optional) Install VS Code for GUI Editing
```bash
# Install VS Code via snap (easiest method)
sudo snap install code --classic

# Launch VS Code
code ~/bni-tlr
```
**Tip**: You can also install the Files app to browse folders visually - it's already installed by default.

#### Step 3: Install Node.js 20
```bash
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
node --version  # Should show v20.x
```

#### Step 4: Install PostgreSQL
```bash
sudo apt install -y postgresql postgresql-contrib

# Start and enable
sudo systemctl enable postgresql
sudo systemctl start postgresql

# Create database and user
sudo -u postgres psql << EOF
CREATE USER bni_admin WITH PASSWORD 'YourSecurePassword123';
CREATE DATABASE bni_tlr OWNER bni_admin;
GRANT ALL PRIVILEGES ON DATABASE bni_tlr TO bni_admin;
EOF
```

#### Step 5: Install PM2 (Process Manager)
```bash
sudo npm install -g pm2
```

#### Step 6: Install Git
```bash
sudo apt install -y git
```

---

### Part D: Deploy BNI TLR Application

#### Step 1: Clone/Copy Project
**Option A: Git Clone (if you have a repo)**
```bash
cd ~
git clone https://github.com/yourusername/bni-tlr.git
cd bni-tlr
```

**Option B: Copy from Windows (via SCP)**
From Windows PowerShell:
```powershell
# Copy project folder to VM
scp -r D:\Projects\GoGreen bni@192.168.1.100:~/bni-tlr
```

#### Step 2: Install Dependencies
```bash
cd ~/bni-tlr
npm install
```

#### Step 3: Configure Environment

**Option A: Using Terminal**
```bash
# Create .env file
cat > .env << 'EOF'
DATABASE_URL="postgresql://bni_admin:YourSecurePassword123@localhost:5432/bni_tlr"
NEXTAUTH_URL="https://tlr.yourdomain.com"
NEXTAUTH_SECRET="GENERATE_THIS_SEE_BELOW"
EOF

# Generate NEXTAUTH_SECRET
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
# Copy output and update .env file
nano .env  # Edit NEXTAUTH_SECRET line
```

**Option B: Using VS Code (GUI)**
1. Open VS Code: `code ~/bni-tlr`
2. Create new file `.env`
3. Paste the environment variables above
4. Generate secret in terminal and paste it

#### Step 4: Initialize Database
```bash
npx prisma migrate deploy
```

#### Step 5: Build Application
```bash
npm run build
```

#### Step 6: Start with Docker Compose (UPDATED METHOD)

**⚠️ Note: This deployment now uses Docker Compose instead of PM2**

```bash
# Build and start containers
cd ~/bni-tlr
docker compose up -d

# Verify containers are running
docker ps

# Check logs
docker logs bni-tlr-app-1
```

**~~Old PM2 Method (No longer used)~~**
```bash
# PM2 is no longer used - kept for reference only
# pm2 start npm --name "bni-tlr" -- start
# pm2 save
# pm2 startup systemd
```

#### Step 7: Verify Running
```bash
# Check container status
docker ps

# Should show both containers running:
# - bni-tlr-app-1 (application)
# - bni-tlr-db-1 (database)

# Test application
curl http://localhost:3000
# Should return HTML
```

---

### Part E: Setup Cloudflare Tunnel

#### Step 1: Install cloudflared
```bash
# Download and install
curl -L https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64.deb -o cloudflared.deb
sudo dpkg -i cloudflared.deb
```

#### Step 2: Authenticate
```bash
cloudflared tunnel login
```
- On Ubuntu Desktop, this will automatically open Firefox with the Cloudflare login page
- Login to your Cloudflare account and select the domain you want to use
- The terminal will confirm authentication when complete

#### Step 3: Create Tunnel
```bash
cloudflared tunnel create bni-tlr
# Note the tunnel ID shown
```

#### Step 4: Configure Tunnel
```bash
mkdir -p ~/.cloudflared
cat > ~/.cloudflared/config.yml << EOF
tunnel: YOUR_TUNNEL_ID_HERE
credentials-file: /home/bni/.cloudflared/YOUR_TUNNEL_ID_HERE.json

ingress:
  - hostname: tlr.yourdomain.com
    service: http://localhost:3000
  - service: http_status:404
EOF
```

#### Step 5: Route DNS
```bash
cloudflared tunnel route dns bni-tlr tlr.yourdomain.com
```

#### Step 6: Install as System Service
```bash
sudo cloudflared service install
sudo systemctl enable cloudflared
sudo systemctl start cloudflared
```

#### Step 7: Verify
```bash
sudo systemctl status cloudflared
# Should show "active (running)"

# Test from anywhere
curl https://tlr.yourdomain.com
```

---

### Part F: Create Admin User

#### Step 1: Create Admin Script
```bash
cat > ~/bni-tlr/scripts/create-admin.ts << 'EOF'
import { PrismaClient } from '@prisma/client';
import { hashPassword } from '../src/lib/auth-utils';
import * as readline from 'readline';

const prisma = new PrismaClient();

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

function question(prompt: string): Promise<string> {
  return new Promise((resolve) => {
    rl.question(prompt, resolve);
  });
}

async function main() {
  console.log('\n=== Create Super Admin User ===\n');

  const email = await question('Email: ');
  const firstName = await question('First Name: ');
  const lastName = await question('Last Name: ');
  const password = await question('Password: ');

  const passwordHash = await hashPassword(password);

  const user = await prisma.user.create({
    data: {
      email: email.toLowerCase(),
      firstName,
      lastName,
      passwordHash,
      role: 'SUPER_ADMIN',
      status: 'ACTIVE',
    },
  });

  console.log(`\n✅ Super Admin created: ${user.email}\n`);

  rl.close();
  await prisma.$disconnect();
}

main().catch(console.error);
EOF
```

#### Step 2: Run Script
```bash
cd ~/bni-tlr
npx ts-node scripts/create-admin.ts
# Follow prompts to create admin
```

---

## Auto-Start Summary (UPDATED for Docker)

| Component | Auto-Start Method | Status |
|-----------|-------------------|--------|
| Hyper-V VM | Automatic Start Action | On host boot |
| Docker Service | systemd enable | On VM boot |
| Docker Containers | Docker restart policy | On Docker start |
| - bni-tlr-db-1 | Container restart policy | Auto-starts with Docker |
| - bni-tlr-app-1 | Container restart policy | Auto-starts after database |
| Cloudflare Tunnel | systemd service | On VM boot |

**Flow**: Windows boots → VM auto-starts → Docker starts → Containers start → Cloudflare tunnel connects → App accessible

**Docker Configuration:**
```bash
# View restart policies
docker inspect bni-tlr-app-1 | grep -A 5 RestartPolicy
docker inspect bni-tlr-db-1 | grep -A 5 RestartPolicy

# Ensure Docker starts on boot
sudo systemctl enable docker
```

---

## Phase 2: Migration to Cloud VPS

When ready to migrate, the process is **nearly identical** since you're already running Ubuntu:

### Step 1: Provision VPS
- DigitalOcean, Hetzner, Vultr ($5-10/mo)
- Select Ubuntu 22.04 LTS
- 1-2 vCPU, 2GB RAM

### Step 2: Export Database
```bash
# On local VM
pg_dump -U bni_admin bni_tlr > backup.sql
scp backup.sql user@vps-ip:~/
```

### Step 3: Setup VPS
**Same commands as Part C & D above** - the setup is identical!

### Step 4: Import Database
```bash
# On VPS
psql -U bni_admin bni_tlr < backup.sql
```

### Step 5: Update DNS
- Point domain to VPS IP instead of Cloudflare Tunnel
- Or keep using Cloudflare Tunnel (same setup)

**Migration time**: ~1-2 hours

---

## Resource Scaling

### If Performance Issues Occur:
1. **Hyper-V Manager** → Right-click VM → Settings
2. **Memory**: Increase Dynamic Memory range (4GB-12GB)
3. **Processor**: Increase to 4 vCPUs
4. Restart VM

### Monitoring Commands:
```bash
# Check memory usage
free -h

# Check CPU usage
htop

# Check disk space
df -h

# Check PM2 processes
pm2 monit
```

---

## Execution Checklist

### Windows Host Setup
- [ ] Enable Hyper-V and restart
- [ ] Download Ubuntu Desktop 22.04 ISO
- [ ] Create External Virtual Switch
- [ ] Create VM (4GB RAM, 50GB disk)
- [ ] Install Ubuntu Desktop

### Ubuntu Desktop Setup
- [ ] Login to Ubuntu Desktop working
- [ ] SSH enabled (optional, for remote access)
- [ ] VS Code installed (optional, for GUI editing)
- [ ] Node.js 20 installed
- [ ] PostgreSQL installed and configured
- [ ] PM2 installed
- [ ] Project copied/cloned
- [ ] Dependencies installed
- [ ] .env configured
- [ ] Database migrated
- [ ] App built and running with PM2
- [ ] Cloudflare tunnel configured
- [ ] Admin user created

### Verification
- [ ] Access https://tlr.yourdomain.com
- [ ] Login with admin credentials
- [ ] Restart VM and verify auto-start
- [ ] Create first chapter
