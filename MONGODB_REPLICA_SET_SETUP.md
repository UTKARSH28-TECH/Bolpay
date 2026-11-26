# BolPay — Local single-node replica set

**Status: applied and verified on 26 Nov 2026.** The administrator step was run by the developer; initiation, `.env` and verification followed. The 13 historical sales were unchanged. The text below records the plan, for rollback or another computer.

**Why:** Phase 6 saves a sale and its stock changes together. MongoDB allows such transactions only on a replica set. One member is enough; it adds no extra copy of the data and is **not a backup**.

## What was found (26 Nov 2026)

| Item | Value |
|---|---|
| Version | MongoDB 9.0.2, Windows service `MongoDB`, automatic start, runs as `NetworkService` |
| Config | `C:\Program Files\MongoDB\Server\9.0\bin\mongod.cfg` |
| Data | `C:\Program Files\MongoDB\Server\9.0\data`, about 295 MB; 96 GB free on C: |
| Network | `127.0.0.1:27017` only; no authentication configured |
| Databases | `admin`, `bolpay`, `config`, `local` |
| `bolpay` | 13 transactions (all without a shop), 1 user, 1 shop, 0 products |
| Tools | `mongosh` and `mongodump` are not installed; the commands below use Node |

## Changes

1. `mongod.cfg`: the line `#replication:` becomes
   ```yaml
   replication:
     replSetName: rs0
     oplogSizeMB: 256
   ```
2. One-time initiation with the single member `127.0.0.1:27017`.
3. `server\.env`: `MONGODB_URI=mongodb://127.0.0.1:27017/bolpay?replicaSet=rs0`

No database is deleted, recreated or migrated. MongoDB adds its own replication records in `local` and `config`.

## Backup

| Backup | State |
|---|---|
| Export of `bolpay`: `backups\bolpay-2026-11-26-before-replica-set\` | **Taken and verified**: restored into a temporary database; counts, content hashes and index counts matched. Includes a copy of `mongod.cfg` |
| Copy of the whole data folder: `backups\mongo-before-rs0\` | Made by step 2, while the service is stopped |

`backups\` is ignored by Git. It contains password hashes: do not share it.

SHA-256 of the 13 historical sales: `fe5708832d2303f763f165731e786033eb62e6950388034a8725f51587829488`

## Rehearsal already done

On a temporary MongoDB (port 27099, copy of the config, separate data folder): the config edit, initiation, a committed and an aborted transaction, restoring the backup and comparing it, a restart, and returning to standalone all worked. The installed service was not touched. The real service was stopped and started when the plan was applied.

## Steps

### 1. Close BolPay
Double-click `STOP_BOLPAY.bat`.

### 2. Reconfigure (Administrator PowerShell)
Right-click Start, choose **Terminal (Admin)**, and paste the whole block. It checks first, and stops at the first error.

```powershell
& {
  $ErrorActionPreference = 'Stop'
  $server = 'C:\Program Files\MongoDB\Server\9.0'
  $cfg = "$server\bin\mongod.cfg"
  $safe = "$env:USERPROFILE\Desktop\bolpay\backups\mongo-before-rs0"
  if (Test-Path $safe) { throw "$safe already exists. Nothing changed." }
  if (@((Get-Content $cfg) -match '^#replication:\s*$').Count -ne 1) { throw 'mongod.cfg is not as expected. Nothing changed.' }
  Stop-Service MongoDB
  New-Item -ItemType Directory $safe | Out-Null
  Copy-Item "$server\data" "$safe\data" -Recurse
  Copy-Item $cfg "$safe\mongod.cfg"
  (Get-Content $cfg) -replace '^#replication:\s*$', "replication:`r`n  replSetName: rs0`r`n  oplogSizeMB: 256" | Set-Content $cfg -Encoding ascii
  Start-Service MongoDB
  Get-Service MongoDB
}
```

Expected: `Running`. If it stopped part-way, run `Start-Service MongoDB` and send the message shown.

Until step 3 is done, MongoDB accepts no writes.

### 3. Initiate (normal terminal, in the project's `server` folder)

```powershell
node scripts/replica-set.js init
```

Expected: `Primary is ready.`

### 4. Update `server\.env`
Set:

```
MONGODB_URI=mongodb://127.0.0.1:27017/bolpay?replicaSet=rs0
```

### 5. Verify (in `server`)

```powershell
node scripts/replica-set.js verify ..\backups\bolpay-2026-11-26-before-replica-set
```

Expected: both transaction checks `true`, `historical sales without a shop: 13, unchanged`, then `VERIFIED`. Other collections may show `different` if BolPay was used after the backup. The check uses its own temporary database and removes it.

Then start BolPay with `START_BOLPAY.bat` and sign in.

Steps 3–5 need no administrator rights and can be run by the assistant after step 2.

## Rollback

### Configuration (the usual case)
Administrator PowerShell:

```powershell
& {
  $ErrorActionPreference = 'Stop'
  $cfg = 'C:\Program Files\MongoDB\Server\9.0\bin\mongod.cfg'
  $saved = "$env:USERPROFILE\Desktop\bolpay\backups\mongo-before-rs0\mongod.cfg"
  if (-not (Test-Path $saved)) { throw 'Saved config not found. Nothing changed.' }
  Stop-Service MongoDB
  Copy-Item $saved $cfg -Force
  Start-Service MongoDB
  Get-Service MongoDB
}
```

Then remove `?replicaSet=rs0` from `server\.env`. Data stays. Leftover replication records are ignored by a standalone server. After Phase 6 is built, checkout will not work on a standalone server.

### Data (only if records are wrong or missing)
Restore into a **new** database and inspect it before using it; the script refuses to write into one that has data:

```powershell
node backups\bolpay-2026-11-26-before-replica-set\restore.mjs bolpay_restored
```

### Whole data folder (last resort)
If MongoDB will not start even with the old config: stop the service, copy the current data folder somewhere safe, empty `...\9.0\data` **without deleting the folder itself** (it holds the service's permissions), copy `backups\mongo-before-rs0\data\*` into it, and start the service. Everything written after step 2 is lost.

## Risks

| Risk | Handling |
|---|---|
| Service does not start after the edit | Configuration rollback |
| Writes fail between steps 2 and 3 | Do step 3 straight away |
| Other programs using this MongoDB are affected | Only BolPay's database was found; they would see a replica set |
| Disk use grows | The change log is capped at about 256 MB |
| A MongoDB reinstall or upgrade replaces the config | Repeat step 2 |
| Mistaking this for redundancy | One member only; keep taking backups |
