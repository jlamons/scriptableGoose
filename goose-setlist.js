// Goose Setlist Widget for Scriptable
// Shows the most recent Goose setlist from elgoose.net
// Supports: home screen (small/medium/large) + lock screen (accessoryRectangular)
//
// Setup:
//   1. Install Scriptable from the App Store (free)
//   2. Open Scriptable, tap + to create a new script
//   3. Paste this entire file in and name it "Goose Setlist"
//   4. Long-press home screen or lock screen -> add widget -> Scriptable
//      -> choose this script. Tap the widget to edit and pick size.

const API = "https://elgoose.net/api/v2";
const UA  = { "User-Agent": "GooseSetlistWidget/1.0" };
const CACHE_FILE = "goose-setlist-cache.json";

// Unicode escapes used to avoid encoding mojibake on copy/paste.
const DOT = "\u2022";      // bullet
const LIVE_DOT = "\u25CF"; // black circle

function cachePath() {
  const fm = FileManager.local();
  return fm.joinPath(fm.cacheDirectory(), CACHE_FILE);
}

function readCache() {
  const fm = FileManager.local();
  const p = cachePath();
  if (!fm.fileExists(p)) return null;
  try { return JSON.parse(fm.readString(p)); }
  catch (e) { return null; }
}

function writeCache(rows) {
  const fm = FileManager.local();
  try { fm.writeString(cachePath(), JSON.stringify(rows)); }
  catch (e) { /* cache is best-effort */ }
}

async function fetchLatestShow() {
  const latest = new Request(`${API}/setlists.json?order_by=showdate&direction=desc&limit=1`);
  latest.headers = UA;
  const { data } = await latest.loadJSON();
  if (!data || !data.length) return null;
  const date = data[0].showdate;

  const full = new Request(`${API}/setlists/showdate/${date}.json`);
  full.headers = UA;
  const resp = await full.loadJSON();
  return resp.data || [];
}

// Fetch fresh data, fall back to cache on any network/parse failure.
async function getLatestShow() {
  try {
    const rows = await fetchLatestShow();
    if (rows && rows.length) writeCache(rows);
    return rows;
  } catch (e) {
    const cached = readCache();
    if (cached && cached.length) return cached;
    throw e;
  }
}

function locStr(r) {
  return [r.city, r.state, r.country].filter(Boolean).join(", ");
}

function showUrl(r) {
  return r.permalink ? `https://elgoose.net/setlists/${r.permalink}` : "https://elgoose.net/setlists/";
}

function groupSets(rows) {
  rows.sort((a, b) => {
    if (a.setnumber !== b.setnumber) return Number(a.setnumber) - Number(b.setnumber);
    return Number(a.position) - Number(b.position);
  });
  const sets = new Map();
  for (const r of rows) {
    const key = `${r.settype}|${r.setnumber}`;
    if (!sets.has(key)) sets.set(key, { type: r.settype, num: r.setnumber, songs: [] });
    sets.get(key).songs.push(r);
  }
  return [...sets.values()];
}

function setLabel(s) {
  if (/encore/i.test(s.type)) return "E";
  if (/soundcheck/i.test(s.type)) return "SC";
  return s.num;
}

function renderSetLine(s) {
  return s.songs.map((r, i) => {
    const sep = i === s.songs.length - 1 ? "" : (r.transition || ", ");
    return r.songname + sep;
  }).join("").trim().replace(/[,\s]+$/, "");
}

function fmtDate(iso) {
  const [y, m, d] = iso.split("-");
  return `${Number(m)}/${Number(d)}/${y.slice(2)}`;
}

function isToday(iso) {
  const t = new Date();
  const pad = n => String(n).padStart(2, "0");
  return iso === `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
}

// ---------- home screen ----------
function buildHomeWidget(rows, family) {
  const w = new ListWidget();
  w.backgroundColor = new Color("#0a0a0a");
  w.setPadding(12, 14, 12, 14);

  const head = rows[0];
  const live = isToday(head.showdate);
  w.url = showUrl(head);

  const topRow = w.addStack();
  topRow.centerAlignContent();
  const title = topRow.addText("GOOSE");
  title.font = Font.boldSystemFont(family === "small" ? 12 : 14);
  title.textColor = new Color("#f5a623");
  topRow.addSpacer();
  if (live) {
    const dot = topRow.addText(`${LIVE_DOT} LIVE`);
    dot.font = Font.boldSystemFont(10);
    dot.textColor = new Color("#ff3b30");
  }
  const dateLine = w.addText(`${fmtDate(head.showdate)} ${DOT} ${head.venuename}`);
  dateLine.font = Font.mediumSystemFont(family === "small" ? 10 : 12);
  dateLine.textColor = Color.white();
  const loc = w.addText(locStr(head));
  loc.font = Font.systemFont(family === "small" ? 9 : 10);
  loc.textColor = new Color("#999999");

  w.addSpacer(6);

  const sets = groupSets(rows);
  const maxLines = family === "large" ? 99 : (family === "medium" ? 6 : 3);
  let lines = 0;

  for (const s of sets) {
    if (lines >= maxLines) break;
    const row = w.addStack();
    row.layoutHorizontally();
    row.topAlignContent();
    const label = row.addText(`${setLabel(s)}: `);
    label.font = Font.boldSystemFont(family === "small" ? 10 : 12);
    label.textColor = new Color("#f5a623");
    const body = row.addText(renderSetLine(s));
    body.font = Font.systemFont(family === "small" ? 10 : 12);
    body.textColor = Color.white();
    body.minimumScaleFactor = 0.7;
    w.addSpacer(3);
    lines += Math.ceil(s.songs.length / (family === "small" ? 3 : 6));
  }

  w.addSpacer();
  const footer = w.addText(head.tourname || "");
  footer.font = Font.italicSystemFont(9);
  footer.textColor = new Color("#777777");
  footer.rightAlignText();

  return w;
}

// ---------- lock screen (accessoryRectangular) ----------
function buildLockWidget(rows) {
  const w = new ListWidget();
  w.backgroundColor = new Color("#000000", 0);

  const head = rows[0];
  const live = isToday(head.showdate);
  w.url = showUrl(head);

  const top = w.addStack();
  top.centerAlignContent();
  const t = top.addText(live ? `GOOSE ${DOT} LIVE` : "GOOSE");
  t.font = Font.boldSystemFont(11);
  top.addSpacer();
  const d = top.addText(fmtDate(head.showdate));
  d.font = Font.systemFont(10);

  const sets = groupSets(rows);
  const lastSet = sets.length ? sets[sets.length - 1] : null;
  if (lastSet) {
    // show the most recent set's last few songs (what you want during a live show)
    const recent = lastSet.songs.slice(-4);
    const line = recent.map((r, i) => {
      const sep = i === recent.length - 1 ? "" : (r.transition || ", ");
      return r.songname + sep;
    }).join("").trim().replace(/[,\s]+$/, "");
    const setHeader = w.addText(`${setLabel(lastSet)}: ${line}`);
    setHeader.font = Font.systemFont(11);
    setHeader.minimumScaleFactor = 0.6;
    setHeader.lineLimit = 2;
  }

  const venue = w.addText(`${head.venuename} ${DOT} ${locStr(head)}`);
  venue.font = Font.systemFont(9);
  venue.textOpacity = 0.7;
  venue.lineLimit = 1;

  return w;
}

// ---------- fallback ----------
function errorWidget(msg) {
  const w = new ListWidget();
  w.backgroundColor = new Color("#0a0a0a");
  const t = w.addText("GOOSE");
  t.font = Font.boldSystemFont(12);
  t.textColor = new Color("#f5a623");
  const e = w.addText(msg);
  e.font = Font.systemFont(10);
  e.textColor = Color.white();
  return w;
}

// ---------- main ----------
let widget;
try {
  const rows = await getLatestShow();
  if (!rows || !rows.length) {
    widget = errorWidget("No setlist data");
  } else {
    const family = config.widgetFamily || "medium";
    if (family.startsWith("accessory")) {
      widget = buildLockWidget(rows);
    } else {
      widget = buildHomeWidget(rows, family);
    }
  }
} catch (e) {
  widget = errorWidget(String(e).slice(0, 80));
}

// refresh roughly every 10 min while a show is likely in progress
widget.refreshAfterDate = new Date(Date.now() + 10 * 60 * 1000);

if (config.runsInWidget) {
  Script.setWidget(widget);
} else {
  // preview in the app
  const family = args.widgetParameter || "medium";
  if (family === "lock") await widget.presentAccessoryRectangular();
  else if (family === "small") await widget.presentSmall();
  else if (family === "large") await widget.presentLarge();
  else await widget.presentMedium();
}
Script.complete();
