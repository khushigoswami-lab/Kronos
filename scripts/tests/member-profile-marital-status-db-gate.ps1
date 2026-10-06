param(
  [string]$Worktree = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path,
  [string]$DumpPath = 'G:\ProtectedCampaigns\BNI\20261003-master-01\20261005-post-ppt-hotfix-04\database.dump'
)

$ErrorActionPreference = 'Stop'

$MigrationName = '20261006114000_member_profile_marital_status_enum'
$BaselineMigrations = @(
  '20261005190000_person_slides_to_designation',
  '20261005191000_ppt_sequence_default',
  '20261005200000_chapter_theme_presets'
)
$Password = [guid]::NewGuid().ToString('N')
$ContainerName = "member-profile-marital-status-gate-$PID"
$Port = 55432
$Started = $false
$TempRoot = Join-Path ([System.IO.Path]::GetTempPath()) "member-profile-marital-status-gate-$PID"

function Require-Success([string]$Operation) {
  if ($LASTEXITCODE -ne 0) { throw "$Operation failed (exit $LASTEXITCODE)" }
}

function Set-Database([string]$Database) {
  $env:DATABASE_URL = "postgresql://postgres:${Password}@127.0.0.1:${Port}/${Database}?schema=public"
}

function Invoke-Psql([string]$Database, [string]$Sql) {
  $encodedSql = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($Sql))
  & docker exec -e "PGPASSWORD=$Password" $ContainerName sh -c "echo $encodedSql | base64 -d | psql -v ON_ERROR_STOP=1 -U postgres -d $Database"
  Require-Success "psql on $Database"
}

function Get-PsqlScalar([string]$Database, [string]$Sql) {
  $encodedSql = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($Sql))
  $value = & docker exec -e "PGPASSWORD=$Password" $ContainerName sh -c "echo $encodedSql | base64 -d | psql -v ON_ERROR_STOP=1 -A -t -q -U postgres -d $Database"
  Require-Success "scalar psql on $Database"
  return ($value | Select-Object -Last 1).Trim()
}

function Invoke-PsqlFile([string]$Database, [string]$File) {
  & docker exec -e "PGPASSWORD=$Password" $ContainerName psql -v ON_ERROR_STOP=1 -U postgres -d $Database -f $File
  Require-Success "psql file $File on $Database"
}

function Confirm-MigrationRaise([string]$Database) {
  $previousErrorAction = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    $output = & docker exec -e "PGPASSWORD=$Password" $ContainerName psql -v ON_ERROR_STOP=1 -U postgres -d $Database -f /tmp/marital-status-migration.sql 2>&1 | Out-String
    $exit = $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $previousErrorAction
  }
  Write-Output '=== POSTGRES RAISE CONFIRMATION FROM SAME MIGRATION SQL ==='
  Write-Output $output.TrimEnd()
  if ($exit -eq 0) { throw 'direct migration replay unexpectedly succeeded' }
  if ($output -notmatch 'Cannot convert MemberProfile\.maritalStatus;\s+unexpected\s+values:\s+''Divorced''') {
    throw 'direct migration replay did not show the required RAISE message'
  }
}

function Restore-Baseline([string]$Database) {
  & docker exec -e "PGPASSWORD=$Password" $ContainerName createdb -U postgres $Database
  Require-Success "createdb $Database"
  & docker exec -e "PGPASSWORD=$Password" $ContainerName pg_restore --schema-only --no-owner --no-privileges -U postgres -d $Database /tmp/database.dump
  Require-Success "schema restore $Database"
  & docker exec $ContainerName pg_restore --data-only -t _prisma_migrations -f /tmp/migration-history.sql /tmp/database.dump
  Require-Success 'migration history extract'
  Invoke-PsqlFile $Database '/tmp/migration-history.sql'
}

function Clone-Baseline([string]$Database) {
  & docker exec -e "PGPASSWORD=$Password" $ContainerName createdb -U postgres -T baseline_before_marital $Database
  Require-Success "createdb clone $Database"
}

function Invoke-Migrate([string]$Database, [string]$SchemaPath, [string]$Label) {
  Set-Database $Database
  Write-Output "=== PRISMA MIGRATE DEPLOY: $Label ==="
  Push-Location $Worktree
  try {
    $previousErrorAction = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
      & npx prisma migrate deploy --schema $SchemaPath 2>&1
      $script:LastMigrateExit = $LASTEXITCODE
    } finally {
      $ErrorActionPreference = $previousErrorAction
    }
  } finally {
    Pop-Location
  }
}

function Write-SourceReceipt([string]$Label, [string[]]$MigrationDirectories) {
  Write-Output "=== SOURCE RECEIPT: $Label ==="
  Push-Location $Worktree
  try {
    $head = (& git rev-parse HEAD).Trim()
    Require-Success 'git rev-parse HEAD'
    Write-Output "HEAD_SHA=$head"
    $status = & git status --short
    Require-Success 'git status --short'
    if ($status) {
      Write-Output 'GIT_STATUS_SHORT_BEGIN'
      $status
      Write-Output 'GIT_STATUS_SHORT_END'
      throw 'worktree must be clean for migration evidence'
    }
    Write-Output 'GIT_STATUS_SHORT=(clean)'
    Write-Output "MIGRATION_DIRECTORY_COUNT=$($MigrationDirectories.Count)"
  } finally {
    Pop-Location
  }
}

$ConversionSeed = @'
ALTER TABLE "Chapter" ALTER COLUMN "updatedAt" SET DEFAULT now();
ALTER TABLE "Member" ALTER COLUMN "updatedAt" SET DEFAULT now();
ALTER TABLE "MemberProfile" ALTER COLUMN "updatedAt" SET DEFAULT now();
CREATE TABLE gate_conversion_input (member_id text PRIMARY KEY, input_value text NULL);
INSERT INTO gate_conversion_input (member_id, input_value) VALUES
  ('20000000-0000-4000-8000-000000000001', 'MARRIED'),
  ('20000000-0000-4000-8000-000000000002', 'Married'),
  ('20000000-0000-4000-8000-000000000003', 'married'),
  ('20000000-0000-4000-8000-000000000004', ' married '),
  ('20000000-0000-4000-8000-000000000005', 'UNMARRIED'),
  ('20000000-0000-4000-8000-000000000006', 'Unmarried'),
  ('20000000-0000-4000-8000-000000000007', 'unmarried'),
  ('20000000-0000-4000-8000-000000000008', 'SINGLE'),
  ('20000000-0000-4000-8000-000000000009', 'Single'),
  ('20000000-0000-4000-8000-000000000010', 'single'),
  ('20000000-0000-4000-8000-000000000011', NULL),
  ('20000000-0000-4000-8000-000000000012', '');
INSERT INTO "Chapter" (id, name, slug) VALUES ('10000000-0000-4000-8000-000000000001', 'Approval Gate', 'approval-gate');
INSERT INTO "Member" (id, "chapterId", "firstName", "lastName", email, company, category, "joinDate")
SELECT member_id, '10000000-0000-4000-8000-000000000001', 'Gate', 'Member', 'gate-' || member_id || '@example.test', 'Gate Co', 'Testing', '2020-01-01T00:00:00Z'
FROM gate_conversion_input;
INSERT INTO "MemberProfile" (id, "profileToken", "memberId", "displayFirstName", "displayLastName", "maritalStatus")
SELECT replace(member_id, '20000000', '30000000'), replace(member_id, '20000000', '40000000'), member_id, 'Gate', 'Member', input_value
FROM gate_conversion_input;
'@
$FailureSeed = @'
ALTER TABLE "Chapter" ALTER COLUMN "updatedAt" SET DEFAULT now();
ALTER TABLE "Member" ALTER COLUMN "updatedAt" SET DEFAULT now();
ALTER TABLE "MemberProfile" ALTER COLUMN "updatedAt" SET DEFAULT now();
INSERT INTO "Chapter" (id, name, slug) VALUES ('50000000-0000-4000-8000-000000000001', 'Approval Failure Gate', 'approval-failure-gate');
INSERT INTO "Member" (id, "chapterId", "firstName", "lastName", email, company, category, "joinDate") VALUES ('60000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', 'Failure', 'Gate', 'failure-gate@example.test', 'Gate Co', 'Testing', '2020-01-01T00:00:00Z');
INSERT INTO "MemberProfile" (id, "profileToken", "memberId", "displayFirstName", "displayLastName", "maritalStatus") VALUES ('70000000-0000-4000-8000-000000000001', '80000000-0000-4000-8000-000000000001', '60000000-0000-4000-8000-000000000001', 'Failure', 'Gate', 'Divorced');
'@
$ClientRead = @'
const { PrismaClient } = require(process.cwd() + '/node_modules/@prisma/client');
const prisma = new PrismaClient();
prisma.memberProfile.findUnique({ where: { memberId: '20000000-0000-4000-8000-000000000001' } })
  .then((row) => { console.log(`PRISMA_CONVERTED_READ=${row?.maritalStatus ?? 'NOT_FOUND'}`); })
  .catch((error) => { console.error(error); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
'@

try {
  if (!(Test-Path -LiteralPath $DumpPath)) { throw "database dump not found: $DumpPath" }
  $sourceMigrations = Get-ChildItem (Join-Path $Worktree 'prisma\migrations') -Directory | Sort-Object Name | Select-Object -ExpandProperty Name
  if ($sourceMigrations.Count -ne 120) { throw "expected 120 current migration directories, found $($sourceMigrations.Count)" }
  foreach ($migration in @($MigrationName) + $BaselineMigrations) {
    if ($sourceMigrations -notcontains $migration) { throw "expected migration not found: $migration" }
  }
  Write-SourceReceipt 'BEFORE GATE' $sourceMigrations

  New-Item -ItemType Directory -Path $TempRoot | Out-Null
  Copy-Item -LiteralPath (Join-Path $Worktree 'prisma') -Destination (Join-Path $TempRoot 'prisma') -Recurse
  Remove-Item -LiteralPath (Join-Path $TempRoot "prisma\migrations\$MigrationName") -Recurse
  $preparationSchema = Join-Path $TempRoot 'prisma\schema.prisma'
  $preparationMigrations = Get-ChildItem (Join-Path $TempRoot 'prisma\migrations') -Directory | Sort-Object Name | Select-Object -ExpandProperty Name
  if ($preparationMigrations.Count -ne ($sourceMigrations.Count - 1)) { throw 'baseline preparation copy did not contain exactly all pre-MR migrations' }
  if ($preparationMigrations -contains $MigrationName) { throw 'baseline preparation copy must exclude only the MR migration' }
  Write-Output '=== BASELINE RECONCILIATION SOURCE ==='
  Write-Output "PREPARATION_MIGRATION_DIRECTORY_COUNT=$($preparationMigrations.Count)"
  Write-Output "PREPARATION_EXCLUDES_ONLY=$MigrationName"

  Set-Content -LiteralPath (Join-Path $TempRoot 'seed-conversion.sql') -Value $ConversionSeed -NoNewline
  Set-Content -LiteralPath (Join-Path $TempRoot 'seed-failure.sql') -Value $FailureSeed -NoNewline
  Set-Content -LiteralPath (Join-Path $TempRoot 'client-read.cjs') -Value $ClientRead -NoNewline

  Push-Location $Worktree
  try { & npx prisma generate; Require-Success 'prisma generate' } finally { Pop-Location }
  & docker run --rm -d --name $ContainerName -e "POSTGRES_PASSWORD=$Password" -p "127.0.0.1:${Port}:5432" postgres:15-alpine
  Require-Success 'Postgres container start'
  $Started = $true
  for ($i = 1; $i -le 30; $i++) {
    & docker exec $ContainerName pg_isready -U postgres -d postgres *> $null
    if ($LASTEXITCODE -eq 0) { break }
    Start-Sleep -Seconds 1
  }
  Require-Success 'Postgres readiness'
  & docker cp $DumpPath "${ContainerName}:/tmp/database.dump"; Require-Success 'dump copy'
  & docker cp (Join-Path $TempRoot 'seed-conversion.sql') "${ContainerName}:/tmp/seed-conversion.sql"; Require-Success 'conversion seed copy'
  & docker cp (Join-Path $TempRoot 'seed-failure.sql') "${ContainerName}:/tmp/seed-failure.sql"; Require-Success 'failure seed copy'
  & docker cp (Join-Path $TempRoot 'client-read.cjs') "${ContainerName}:/tmp/client-read.cjs"; Require-Success 'Prisma read script copy'
  & docker cp (Join-Path $Worktree "prisma\migrations\$MigrationName\migration.sql") "${ContainerName}:/tmp/marital-status-migration.sql"; Require-Success 'migration copy'

  Restore-Baseline 'baseline_before_marital'
  Invoke-Migrate 'baseline_before_marital' $preparationSchema 'BASELINE RECONCILIATION (119 directories)'
  if ($LastMigrateExit -ne 0) { throw "baseline reconciliation failed (exit $LastMigrateExit)" }
  Invoke-Psql 'baseline_before_marital' 'SELECT migration_name, finished_at, applied_steps_count FROM _prisma_migrations WHERE migration_name IN (''20261005190000_person_slides_to_designation'', ''20261005191000_ppt_sequence_default'', ''20261005200000_chapter_theme_presets'') ORDER BY migration_name;'
  $reconciled = Get-PsqlScalar 'baseline_before_marital' 'SELECT count(*) FROM _prisma_migrations WHERE migration_name IN (''20261005190000_person_slides_to_designation'', ''20261005191000_ppt_sequence_default'', ''20261005200000_chapter_theme_presets'') AND finished_at IS NOT NULL;'
  if ($reconciled -ne '3') { throw "baseline reconciliation expected 3 completed historical migrations, found $reconciled" }

  Write-Output '=== GATE 1 DB A STAGING PATH: BEFORE ==='
  Clone-Baseline 'db_a'
  Invoke-Psql 'db_a' 'SELECT migration_name, finished_at, applied_steps_count FROM _prisma_migrations ORDER BY migration_name;'
  Invoke-Psql 'db_a' 'SELECT data_type, udt_name FROM information_schema.columns WHERE table_schema = ''public'' AND table_name = ''MemberProfile'' AND column_name = ''maritalStatus'';'
  Invoke-Migrate 'db_a' (Join-Path $Worktree 'prisma\schema.prisma') 'DB A CURRENT WORKTREE (120 directories)'
  if ($LastMigrateExit -ne 0) { throw "DB A migrate deploy failed (exit $LastMigrateExit)" }
  $dbANew = Get-PsqlScalar 'db_a' "SELECT string_agg(migration_name, ',' ORDER BY migration_name) FROM _prisma_migrations WHERE migration_name = '$MigrationName' AND finished_at IS NOT NULL;"
  if ($dbANew -ne $MigrationName) { throw "DB A did not apply exactly the MR migration: $dbANew" }
  Write-Output "DB_A_APPLIED_ONLY=$dbANew"
  Write-Output '=== GATE 1 DB A STAGING PATH: AFTER ==='
  Invoke-Psql 'db_a' 'SELECT migration_name, finished_at, applied_steps_count FROM _prisma_migrations ORDER BY migration_name;'
  Invoke-Psql 'db_a' 'SELECT c.data_type, c.udt_name, e.enumlabel FROM information_schema.columns c JOIN pg_type t ON t.typname = c.udt_name JOIN pg_namespace n ON n.oid = t.typnamespace JOIN pg_enum e ON e.enumtypid = t.oid WHERE c.table_schema = ''public'' AND c.table_name = ''MemberProfile'' AND c.column_name = ''maritalStatus'' AND n.nspname = ''public'' ORDER BY e.enumsortorder;'

  Write-Output '=== GATE 2 CONVERSION ==='
  Clone-Baseline 'conversion'
  Invoke-Psql 'conversion' 'ALTER TABLE "MemberProfile" ALTER COLUMN "maritalStatus" TYPE TEXT USING "maritalStatus"::text;'
  Invoke-PsqlFile 'conversion' '/tmp/seed-conversion.sql'
  Invoke-Migrate 'conversion' (Join-Path $Worktree 'prisma\schema.prisma') 'CONVERSION CURRENT WORKTREE (120 directories)'
  if ($LastMigrateExit -ne 0) { throw "conversion migrate deploy failed (exit $LastMigrateExit)" }
  Invoke-Psql 'conversion' 'SELECT COALESCE(quote_nullable(i.input_value), ''NULL'') AS input_value, COALESCE(p."maritalStatus"::text, ''NULL'') AS resulting_value FROM gate_conversion_input i JOIN "MemberProfile" p ON p."memberId" = i.member_id ORDER BY i.member_id;'

  Write-Output '=== GATE 3 UNEXPECTED VALUE: REQUIRED FAILURE ==='
  Clone-Baseline 'failure'
  Invoke-Psql 'failure' 'ALTER TABLE "MemberProfile" ALTER COLUMN "maritalStatus" TYPE TEXT USING "maritalStatus"::text;'
  Invoke-PsqlFile 'failure' '/tmp/seed-failure.sql'
  Invoke-Migrate 'failure' (Join-Path $Worktree 'prisma\schema.prisma') 'FAILURE CURRENT WORKTREE (120 directories)'
  if ($LastMigrateExit -eq 0) { throw 'unexpected Divorced value was accepted' }
  Write-Output "EXPECTED_FAILURE_EXIT=$LastMigrateExit"
  Confirm-MigrationRaise 'failure'
  Invoke-Psql 'failure' 'SELECT data_type, udt_name FROM information_schema.columns WHERE table_schema = ''public'' AND table_name = ''MemberProfile'' AND column_name = ''maritalStatus'';'
  Invoke-Psql 'failure' 'SELECT "maritalStatus" AS unexpected_row_value FROM "MemberProfile" WHERE "memberId" = ''60000000-0000-4000-8000-000000000001'';'
  Invoke-Psql 'failure' "SELECT migration_name, finished_at, rolled_back_at, applied_steps_count FROM _prisma_migrations WHERE migration_name = '$MigrationName';"

  Write-Output '=== GATE 4 PRISMA READ OF CONVERTED ROW ==='
  Set-Database 'conversion'
  Push-Location $Worktree
  try { & node (Join-Path $TempRoot 'client-read.cjs'); Require-Success 'Prisma converted read' } finally { Pop-Location }
  Write-SourceReceipt 'AFTER GATE' $sourceMigrations
  Write-Output '=== MEMBER PROFILE MARITAL STATUS DB GATE PASS ==='
} finally {
  if ($Started) { & docker stop $ContainerName | Out-Null }
  if (Test-Path -LiteralPath $TempRoot) { Remove-Item -LiteralPath $TempRoot -Recurse -Force }
}
