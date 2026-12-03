import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const DATA_DIR = process.env.DATA_DIR || "/app/data";
const GIST_ID = (process.env.BACKUP_GIST_ID || "").trim();
const TOKEN = (process.env.BACKUP_GITHUB_TOKEN || "").trim();
const GIST_FILENAME = "9router-data.tar.gz.b64";
const TMP_ARCHIVE = "/tmp/9router-data.tar.gz";

if (!GIST_ID || !TOKEN) {
  process.exit(0);
}

const headers = {
  Authorization: `Bearer ${TOKEN}`,
  Accept: "application/vnd.github+json",
  "User-Agent": "9router-render-backup",
  "X-GitHub-Api-Version": "2022-11-28",
};

function hasExistingData(dir) {
  if (!fs.existsSync(dir)) return false;
  const entries = fs.readdirSync(dir);
  return entries.some((name) => name !== "." && name !== "..");
}

async function restore() {
  if (hasExistingData(DATA_DIR)) {
    console.log("[backup-sync] DATA_DIR already has data, skipping restore.");
    return;
  }

  console.log("[backup-sync] Fetching backup from GitHub Gist...");
  const res = await fetch(`https://api.github.com/gists/${GIST_ID}`, { headers });
  if (!res.ok) {
    throw new Error(`GitHub Gist fetch failed: ${res.status} ${res.statusText}`);
  }

  const gist = await res.json();
  const file = gist.files?.[GIST_FILENAME];
  if (!file || !file.content) {
    console.log("[backup-sync] No existing backup found in Gist. Starting fresh.");
    return;
  }

  let content = file.content;
  if (file.truncated && file.raw_url) {
    const rawRes = await fetch(file.raw_url, { headers });
    if (!rawRes.ok) {
      throw new Error(`GitHub Gist raw fetch failed: ${rawRes.status}`);
    }
    content = await rawRes.text();
  }

  const buf = Buffer.from(content.trim(), "base64");
  if (buf.length === 0) {
    console.log("[backup-sync] Backup file in Gist is empty. Starting fresh.");
    return;
  }

  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(TMP_ARCHIVE, buf);
  execFileSync("tar", ["-xzf", TMP_ARCHIVE, "-C", DATA_DIR]);
  fs.rmSync(TMP_ARCHIVE, { force: true });
  console.log("[backup-sync] Restored DATA_DIR from GitHub Gist.");
}

async function backup() {
  if (!hasExistingData(DATA_DIR)) {
    console.log("[backup-sync] DATA_DIR is empty, skipping backup.");
    return;
  }

  execFileSync("tar", ["-czf", TMP_ARCHIVE, "-C", DATA_DIR, "."]);
  const b64 = fs.readFileSync(TMP_ARCHIVE).toString("base64");
  fs.rmSync(TMP_ARCHIVE, { force: true });

  const res = await fetch(`https://api.github.com/gists/${GIST_ID}`, {
    method: "PATCH",
    headers: {
      ...headers,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      files: {
        [GIST_FILENAME]: {
          content: b64,
        },
      },
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`GitHub Gist update failed: ${res.status} ${text}`);
  }
  console.log("[backup-sync] Backed up DATA_DIR to GitHub Gist.");
}

const action = process.argv[2];
try {
  if (action === "restore") {
    await restore();
  } else if (action === "backup") {
    await backup();
  } else {
    console.error("Usage: node backup-sync.mjs <restore|backup>");
    process.exit(1);
  }
} catch (err) {
  console.error(`[backup-sync] ${action} error:`, err.message);
  // Do not crash container startup/shutdown on transient network errors
  process.exit(0);
}
