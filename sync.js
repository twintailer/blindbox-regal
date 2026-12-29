// Sammlung liegt als collection.json im Branch "data", damit nicht jedes Häkchen die Seite neu veröffentlicht.
const REPO = 'twintailer/blindbox-regal';
const BRANCH = 'data';
const API = `https://api.github.com/repos/${REPO}/contents/collection.json`;
const RAW = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/collection.json`;

const LISTS = ['owned', 'wish', 'skip'];
export const empty = () => ({ owned: {}, wish: {}, skip: {} });

// ops: { figurId: { owned|wish|skip: Datum|null } } – null heißt "entfernen"
export function applyOps(collection, ops) {
  const next = { ...collection };
  for (const list of LISTS) next[list] = { ...collection[list] };
  for (const [id, change] of Object.entries(ops)) {
    for (const list of LISTS) {
      if (!(list in change)) continue;
      if (change[list]) next[list][id] = change[list];
      else delete next[list][id];
    }
  }
  return next;
}

// Entfernt nur, was wirklich gespeichert wurde; neuere Klicks während des Speicherns bleiben stehen.
export function dropSaved(ops, saved) {
  const rest = {};
  for (const [id, change] of Object.entries(ops)) {
    const open = Object.entries(change).filter(([list, value]) => !(id in saved) || saved[id][list] !== value);
    if (open.length) rest[id] = Object.fromEntries(open);
  }
  return rest;
}

export class SyncError extends Error {
  constructor(status) {
    super(`GitHub ${status}`);
    this.badKey = [401, 403, 404].includes(status);
  }
}

const headers = key => ({ Accept: 'application/vnd.github+json', Authorization: `Bearer ${key}` });

async function readWithSha(key) {
  const res = await fetch(`${API}?ref=${BRANCH}&t=${Date.now()}`, { headers: headers(key), cache: 'no-store' });
  if (!res.ok) throw new SyncError(res.status);
  const file = await res.json();
  return { sha: file.sha, collection: { ...empty(), ...JSON.parse(atob(file.content.replace(/\s/g, ''))) } };
}

export async function load(key) {
  if (key) return (await readWithSha(key)).collection;
  const res = await fetch(`${RAW}?t=${Date.now()}`, { cache: 'no-store' });
  if (!res.ok) throw new SyncError(res.status);
  return { ...empty(), ...(await res.json()) };
}

export async function save(key, ops, message = 'Sammlung aktualisiert') {
  for (let attempt = 1; ; attempt++) {
    const { sha, collection } = await readWithSha(key);
    const next = applyOps(collection, ops);
    const res = await fetch(API, {
      method: 'PUT',
      headers: headers(key),
      body: JSON.stringify({ message, branch: BRANCH, sha, content: btoa(JSON.stringify(next, null, 1)) }),
    });
    if (res.ok) return next;
    // 409: ein anderes Gerät war schneller – neu lesen und die eigenen Änderungen darauf anwenden
    if (res.status !== 409 || attempt === 4) throw new SyncError(res.status);
  }
}
