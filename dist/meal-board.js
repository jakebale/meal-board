/* Meal Board: a big, readable meals + appointments screen for Home Assistant.
 *
 * type: custom:meal-board
 * meals: calendar.meals                 (required)
 * calendars:                            (optional, any number)
 *   - calendar.family
 *   - entity: calendar.person_one
 *     name: Alex                        (coloured label on their appointments)
 *     color: "#1d5fa8"                  (optional, otherwise picked for you)
 * messages: calendar.messages           (optional, family messages; see family-message below)
 * labels: [Lunch, Tea]                  (optional, e.g. [Dinner, Tea] or [Breakfast, Lunch, Dinner])
 * hide_header: false                    (true if the HA top bar is hidden)
 *
 * Everything here, plus theme, font, sizes and colours, can be set in the card's edit form.
 *
 * The event title is the main. Put anything else in the description, one per line:
 *   Extras: Fruit
 *   Pudding: Apple crumble
 *   Prep: Take the mince out            (shown on the day before instead)
 *   7pm carer: Serve the crumble        (a job for that visit, the same day)
 *   7pm carer day before: Take the mince out of the freezer
 *   Bringing: Sam                       (or Cooking: Sam)
 *   Not at home
 *
 * Two labels: before 15:00 = first, later or all-day = second.
 * Three labels: before 11:00 = first, before 16:00 = second, later or all-day = third.
 */
const DAY = 86400000;
const midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const range = (from, to) =>
  `?start=${encodeURIComponent(from.toISOString())}&end=${encodeURIComponent(to.toISOString())}`;

// Colours that stay easy to tell apart, including for most colour-blind people.
const PEOPLE = ["#1d5fa8", "#b04a00", "#7a2f8f", "#5a4a42"];

const CSS_OK = (color) => typeof color === "string" && window.CSS.supports("color", color);

// Any CSS colour or [r, g, b] list, as "#rrggbb".
function toHex(color, fallback) {
  if (Array.isArray(color) && color.length === 3) {
    return `#${color.map((v) => Math.max(0, Math.min(255, Math.round(+v) || 0)).toString(16).padStart(2, "0")).join("")}`;
  }
  if (!CSS_OK(color)) return fallback;
  const c = document.createElement("canvas").getContext("2d");
  c.fillStyle = color;
  return /^#[0-9a-f]{6}$/i.test(c.fillStyle) ? c.fillStyle : fallback;
}
const toRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (a, b, part) => toHex(toRgb(a).map((v, i) => v * (1 - part) + toRgb(b)[i] * part));
function lightness(hex) {
  const [r, g, b] = toRgb(hex).map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
  const [x, y] = [lightness(a), lightness(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
// Keeps the chosen colour unless it can't be read on that background.
function readable(color, bg) {
  if (contrast(color, bg) >= 4.5) return color;
  return contrast("#000000", bg) > contrast("#ffffff", bg) ? "#000000" : "#ffffff";
}
function labelStyle(color, fallback) {
  const bg = toHex(color, fallback);
  return `background:${bg};color:${contrast("#000000", bg) > contrast("#ffffff", bg) ? "#000" : "#fff"}`;
}

const THEMES = {
  garden: { background: "#fbf7ee", text_color: "#1d2a26", heading_color: "#1f5c4a", highlight_color: "#a03c12", week_background: "#1f5c4a", week_text_color: "#ffffff", message_background: "#ffdca8" },
  blue: { background: "#f3f7fc", text_color: "#14213d", heading_color: "#1d4e89", highlight_color: "#a84300", week_background: "#1d4e89", week_text_color: "#ffffff", message_background: "#ffe29a" },
  dark: { background: "#16201d", text_color: "#f3efe4", heading_color: "#9fd8c0", highlight_color: "#ffb070", week_background: "#26352f", week_text_color: "#f3efe4", message_background: "#5a3d10" },
  contrast: { background: "#ffffff", text_color: "#000000", heading_color: "#000000", highlight_color: "#9a0000", week_background: "#000000", week_text_color: "#ffffff", message_background: "#ffe600" },
};
const FONTS = {
  standard: 'Roboto,"Segoe UI",Arial,sans-serif',
  easy: '"Meal Board Easy Read",Roboto,Arial,sans-serif',
  serif: 'Georgia,"Noto Serif",serif',
  handwritten: '"Comic Sans MS","Comic Neue",casual,cursive',
};
const LOOK = { theme: "garden", font: "standard", text_size: 100, week_size: 100, show_clock: true, show_week: true, show_carers: true, clock_24h: false, hide_header: false, night_mode: false, night_from: "20:00:00", night_to: "07:00:00" };
const minutes = (t, d) => { const m = /^(\d{1,2}):(\d{2})/.exec(t || d); return m ? +m[1] * 60 + +m[2] : 0; };
function isNight(cfg, now) {
  if (!cfg.night_mode) return false;
  const [a, b, n] = [minutes(cfg.night_from, LOOK.night_from), minutes(cfg.night_to, LOOK.night_to), now.getHours() * 60 + now.getMinutes()];
  return a <= b ? n >= a && n < b : n >= a || n < b;
}
const themeOf = (cfg) => THEMES[cfg.theme] || THEMES.garden;

function lookStyle(cfg, night) {
  const t = night ? THEMES.dark : themeOf(cfg);
  const c = Object.fromEntries(Object.keys(t).map((k) => [k, night ? t[k] : toHex(cfg[k], t[k])]));
  const text = readable(c.text_color, c.background);
  const week = readable(c.week_text_color, c.week_background);
  const font = FONTS[cfg.font] || (cfg.font ? `"${String(cfg.font).replace(/[^\w \-]/g, "")}",${FONTS.standard}` : FONTS.standard);
  return Object.entries({
    "--bg": c.background, "--text": text, "--font": font,
    "--muted": readable(mix(text, c.background, 0.25), c.background),
    "--accent": readable(c.heading_color, c.background), "--hi": readable(c.highlight_color, c.background),
    "--accent-text": readable(c.background, readable(c.heading_color, c.background)),
    "--msg": c.message_background, "--msg-text": readable(text, c.message_background),
    "--week-bg": c.week_background, "--week-text": week, "--week-line": mix(week, c.week_background, 0.65),
    "--week-muted": readable(mix(week, c.week_background, 0.18), c.week_background),
    "--week-hi": readable("#ffdca8", c.week_background),
  }).map(([k, v]) => `${k}:${v}`).join(";");
}

// Use the meal names if there are two or three of them, otherwise the usual pair.
const mealNames = (cfg) => {
  const l = (Array.isArray(cfg.labels) ? cfg.labels : []).map((x) => String(x ?? "").trim()).filter(Boolean);
  return l.length === 2 || l.length === 3 ? l : ["Lunch", "Tea"];
};
const pct = (v) => Math.max(50, Math.min(200, Number(v) || 100)) / 100;
const guess = (hass, word) => Object.keys(hass?.states || {}).find((id) => id.startsWith("calendar.") && id.includes(word));

// Event start hour decides the meal: 2 labels split at 15:00, 3 labels at 11:00 and 16:00.
function slotOf(count, allDay, hour) {
  const cuts = count === 2 ? [15] : [11, 16];
  const i = allDay ? -1 : cuts.findIndex((h) => hour < h);
  return i < 0 ? cuts.length : i;
}

// "Pudding: Crumble" becomes { name, value }. Google may send HTML, so turn it into plain text.
function parseNotes(notes) {
  const html = (notes || "").replace(/<br\s*\/?>|<\/(p|div|li)>/gi, "\n");
  const text = new DOMParser().parseFromString(html, "text/html").body.textContent;
  return text.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
    const m = l.match(/^([^:]{1,40}):\s*(.*)$/);
    return m ? { name: m[1].trim(), value: m[2] } : { name: "", value: l };
  }).filter((x) => x.value);
}

// One meal, read from a calendar event. Notes for carers are lines such as
//   7pm carer: Serve the rice pudding
//   7pm carer day before: Take the mince out of the freezer
//   Prep: anything for the day before, for anyone
const CARER = /^(\d{1,2})(?:\.(\d{2}))?\s*(am|pm)\s+carer(\s+(?:the\s+)?day\s+before)?$/i;
const LOOSE = /^(\d{1,2}(?:[.:]\d{2})?\s*(?:am|pm)\s+carer)\s+(?:to\s+|[-–]\s*)(.+)$/i; // "7PM carer to defrost"
function readMeal(ev) {
  const m = { title: ev?.summary || "", fields: [], notes: [], who: "", how: "Cooking", out: false, other: [] };
  for (const p of parseNotes(ev?.description)) {
    const loose = !p.name && p.value.match(LOOSE);
    const name = loose ? loose[1].replace(":", ".") : p.name, value = loose ? loose[2] : p.value;
    const low = name.toLowerCase(), c = name.match(CARER);
    if (c && +c[1] >= 1 && +c[1] <= 12) {
      m.notes.push({ at: `${pad((+c[1] % 12) + (c[3].toLowerCase() === "pm" ? 12 : 0))}:${c[2] || "00"}`, before: !!c[4], text: value });
    } else if (low === "prep") m.notes.push({ at: "", before: true, text: value });
    else if (low === "cooking" || low === "bringing") { m.who = value; m.how = low === "cooking" ? "Cooking" : "Bringing"; }
    else if (!name && /^not (eating )?at home$/i.test(value)) m.out = true;
    else if (name) m.fields.push([name, value]);
    else m.other.push(value);
  }
  return m;
}
const blankMeal = (m) => !m.title.trim() && !m.out && !m.who.trim() && !m.other.length && !m.fields.some((f) => f[1].trim()) && !m.notes.some((n) => n.text.trim());
const clock12 = (t, dot = ":") => { const [h, min] = t.split(":").map(Number); return `${h % 12 || 12}${min ? `${dot}${pad(min)}` : ""}${h < 12 ? "am" : "pm"}`; };
const visitName = (t) => `${clock12(t).replace(/(am|pm)/, " $1")} carer`;
const noteLine = (n) => (n.at ? `${clock12(n.at, ".")} carer${n.before ? " day before" : ""}: ${n.text.trim()}` : `Day before: ${n.text.trim()}`);
const whoLine = (m) => (!m.who.trim() ? "" : m.how === "Bringing" ? `${m.who.trim()} is bringing it` : `${m.who.trim()} is cooking`);
const writeMeal = (m) => [
  ...m.fields.filter((f) => f[1].trim()).map((f) => `${f[0]}: ${f[1].trim()}`),
  ...(m.who.trim() ? [`${m.how}: ${m.who.trim()}`] : []),
  ...m.notes.filter((n) => n.text.trim()).map((n) => (n.at ? noteLine(n) : `Prep: ${n.text.trim()}`)),
  ...(m.out ? ["Not at home"] : []), ...m.other].join("\n");
// A meal small enough to keep in the change log, with its times in case it has to be put back.
const packMeal = (m, ev) => (blankMeal(m) ? null : { t: m.title, d: writeMeal(m), ...(ev ? { s: ev.start.dateTime || ev.start.date, e: ev.end.dateTime || ev.end.date } : {}) });
const unpackMeal = (x) => (x ? { ...readMeal({ summary: x.t, description: x.d }), ...(x.s ? { start: x.s, end: x.e } : {}) } : readMeal());
// "3pm", "15:00" and "15:00:00" all work
const visitTimes = (cfg) => {
  const list = (Array.isArray(cfg.visits) ? cfg.visits : ["15:00", "19:00"]).map((v) => {
    const x = /^\s*(\d{1,2})(?:[:.](\d{2}))?(?::\d{2})?\s*(am|pm)?\s*$/i.exec(String(v ?? ""));
    if (!x) return null;
    const h = x[3] ? (+x[1] % 12) + (x[3].toLowerCase() === "pm" ? 12 : 0) : +x[1];
    return h < 24 && +(x[2] || 0) < 60 ? `${pad(h)}:${x[2] || "00"}` : null;
  });
  return [...new Set(list.filter(Boolean))].sort();
};

// Shopping aisles. The first match wins, so tins and frozen things come before what's in them.
const AISLE_ITEM = "(aisle choices)";
const DISH_ITEM = "(dish list)"; // every dish you've used, ones you've removed, and renames
const AISLES = ["Fruit and veg", "Bakery", "Meat and fish", "Dairy and eggs", "Cupboard", "Frozen", "Drinks", "Other"];
const words = (list) => new RegExp(`\\b(?:${list})(?:e?s)?\\b`, "i");
const AISLE_RULES = [
  ["Other", words("(?:kitchen|toilet|loo) roll|foil|cling ?film|washing|bleach|soap|shampoo|toothpaste|tissue|bin bag|(?:cat|dog) food")],
  ["Fruit and veg", words("butternut(?: squash)?")],
  ["Frozen", words("frozen|ice cream|ice loll(?:y|ie)|fish finger|oven chip|waffle|sorbet|arctic roll")],
  ["Cupboard", words("tin|tinned|can|canned|jar|dried|stock|gravy|peanut butter|coconut milk|baked bean|cream cracker|tomato puree|tomato ketchup|ketchup|chopped tomato(?:e)?|black pepper|white pepper|ground pepper|chilli powder|garlic powder|rice pudding|custard|evaporated milk|condensed milk|soup|crisp|bread ?crumb|breadcrumb|corn ?flour|lemon curd|fruit cake mix")],
  ["Drinks", words("juice|squash|cordial|lemonade|cola|water|beer|wine|sherry|teabag|tea bag|coffee|hot chocolate|horlicks|ovaltine")],
  ["Bakery", words("bread|loaf|loave|roll|bun|bap|crumpet|teacake|scone|muffin|bagel|wrap|pitta|croissant|cake|pastr(?:y|ie)|pie case|naan")],
  ["Meat and fish", words("mince|beef|lamb|pork|chicken|turkey|ham|bacon|sausage|gammon|steak|liver|kidney|corned beef|salami|burger|duck|salmon|cod|haddock|tuna|prawn|fish|mackerel|kipper|plaice|trout")],
  ["Dairy and eggs", words("milk|butter|margarine|spread|cheese|cheddar|mozzarella|parmesan|yog(?:h)?urt|cream|creme fraiche|egg|lard|trifle|quark")],
  ["Fruit and veg", words("potato|onion|carrot|leek|pea|bean|sprout|cabbage|cauliflower|broccoli|swede|parsnip|turnip|celery|lettuce|salad|cucumber|tomato|pepper|mushroom|spinach|kale|courgette|aubergine|beetroot|sweetcorn|garlic|ginger|chilli|parsley|mint|coriander|basil|thyme|rosemary|herb|radish|asparagus|avocado|butternut|pumpkin|apple|banana|grape|pear|orange|satsuma|clementine|lemon|lime|strawberr(?:y|ie)|raspberr(?:y|ie)|blueberr(?:y|ie)|blackberr(?:y|ie)|plum|peach|melon|pineapple|kiwi|mango|rhubarb|cherr(?:y|ie)|fruit|veg|vegetable")],
  ["Cupboard", words("flour|sugar|salt|pepper|rice|pasta|spaghetti|macaroni|noodle|lasagne|oil|vinegar|sauce|mustard|mayonnaise|mayo|honey|jam|marmalade|jelly|cereal|oat|porridge|cornflake|weetabix|biscuit|cracker|chocolate|lentil|spice|cinnamon|nutmeg|curry|paste|powder|syrup|treacle|raisin|sultana|currant|nut|almond|baking|yeast|sponge finger|stuffing|pickle|chutney|tea|cocoa|semolina|suet")],
];
const guessAisle = (text) => (AISLE_RULES.find(([, re]) => re.test(text)) || ["Other"])[0];
// "2 x 500g Mince ×2" -> "mince", so a remembered aisle works for any amount
const plainItem = (text) => text.toLowerCase().replace(/\s*×\d+$/, "").replace(/^(?:[\d.,/½¼¾]+\s*(?:x\b|kg\b|g\b|ml\b|l\b|litres?\b|pints?\b|oz\b|lbs?\b|packs?\b|bags?\b|bunch(?:es)?\b|bottles?\b)?\s*(?:of\s+)?)+/, "").trim() || text.toLowerCase().trim();

// ---- Stock. A line such as "2 tins of baked beans" matches the stock item "Baked beans".
const PLACES = ["Freezer", "Fridge", "Cupboard"];
const TIN = /\b(?:tins?|tinned|cans?|canned)\b/i;
const stem = (w) => (w.length <= 3 ? w : w.endsWith("ies") && w.length > 4 ? `${w.slice(0, -3)}y` : w.endsWith("oes") ? w.slice(0, -2) : /[^s]s$/.test(w) ? w.slice(0, -1) : w);
const stockKey = (text) => plainItem(text).replace(/\b(?:tins?|tinned|cans?|canned|jars?|packs?|packets?|bags?|box(?:es)?|bottles?|of|frozen)\b/g, " ").split(/[^a-z0-9&']+/).filter(Boolean).map(stem).join(" ");
// How many of the item a line asks for. "500g mince" is one, "2 x 500g mince" is two.
function howMany(text) {
  const lead = /^\s*(\d+)(?!\d|[.,/]\d)\s*(x\b)?\s*([a-z]*)/i.exec(text);
  const unit = lead && !lead[2] && /^(?:kg|g|ml|l|litres?|pints?|oz|lbs?|slices?|rashers?|tbsp|tsp|cups?|cloves?|handfuls?|spoons?)$/i.test(lead[3]);
  const times = /×(\d+)\s*$/.exec(text);
  return Math.max(1, lead && !unit ? +lead[1] : 1) * (times ? +times[1] : 1);
}
function readStock(it) {
  const v = {};
  for (const l of (it.description || "").split("\n")) { const i = l.indexOf(":"); if (i > 0) v[l.slice(0, i).trim().toLowerCase()] = l.slice(i + 1).trim(); }
  const counted = new Date(v.counted || 0);
  return { uid: it.uid, name: it.summary, key: stockKey(it.summary), tin: TIN.test(it.summary),
    place: PLACES.includes(v.place) ? v.place : "Cupboard", have: Math.max(0, parseInt(v.have, 10) || 0), counted: isNaN(counted) ? new Date(0) : counted,
    keep: Math.max(0, parseInt(v["keep at least"], 10) || 0), useBy: /^\d{4}-\d\d-\d\d$/.test(v["use by"] || "") ? v["use by"] : "", auto: (v["counts down"] || "yes").toLowerCase() !== "no" };
}
const writeStock = (x) => [`Place: ${x.place}`, `Have: ${x.have}`, `Counted: ${x.counted.toISOString()}`, ...(x.keep ? [`Keep at least: ${x.keep}`] : []),
  ...(x.useBy ? [`Use by: ${x.useBy}`] : []), ...(x.auto ? [] : ["Counts down: no"])].join("\n");
function findStock(items, line) {
  const key = stockKey(line), tin = TIN.test(line);
  return key ? items.find((x) => x.key === key && (tin ? x.place === "Cupboard" : /\bfrozen\b/i.test(line) ? x.place === "Freezer" : !x.tin)) : undefined;
}

const byAisle = (list) => list.sort((a, b) => AISLES.indexOf(a.aisle) - AISLES.indexOf(b.aisle) || a.text.localeCompare(b.text));

const CSS = `
:host { display:block; }
.board { --s:1; --u:8px; box-sizing:border-box; height:calc(100vh - var(--top)); overflow:hidden;
  display:grid; grid-template-columns:minmax(0,1.75fr) minmax(0,1fr);
  background:var(--bg); color:var(--text); font-family:var(--font); }
.today, .week { box-sizing:border-box; min-height:0; overflow:hidden; padding:calc(3.5 * var(--u)) calc(4.8 * var(--u)); }
.today { display:flex; flex-direction:column; }
.now { font-size:calc(6 * var(--u) * var(--s)); line-height:1.15; font-weight:700; color:var(--accent); }
.date { font-size:calc(3.8 * var(--u) * var(--s)); color:var(--accent); margin:0 0 calc(2.5 * var(--u)); }
.note { font-size:calc(4.8 * var(--u) * var(--s)); line-height:1.2; font-weight:500; background:var(--msg); color:var(--msg-text); border-radius:calc(1.5 * var(--u)); padding:calc(1.4 * var(--u)) calc(2 * var(--u)); margin-bottom:calc(2 * var(--u)); overflow-wrap:anywhere; }
.meal.next .slot { color:var(--hi); font-weight:700; }
.meal.next .dish { font-size:calc(10 * var(--u) * var(--s)); }
.meal.later .dish { font-size:calc(6.6 * var(--u) * var(--s)); }
.meal.past { margin-bottom:calc(2 * var(--u) * var(--s)); }
.meal.past .slot { font-size:calc(2.8 * var(--u) * var(--s)); }
.meal.past .dish { font-size:calc(4.2 * var(--u) * var(--s)); font-weight:500; color:var(--muted); }
.meal { margin-bottom:calc(3 * var(--u) * var(--s)); }
.slot { font-size:calc(3.6 * var(--u) * var(--s)); color:var(--muted); }
.dish { font-size:calc(8.6 * var(--u) * var(--s)); line-height:1.1; font-weight:700; overflow-wrap:anywhere; }
.part { font-size:calc(5 * var(--u) * var(--s)); line-height:1.25; overflow-wrap:anywhere; }
.part span { color:var(--muted); }
.none { font-size:calc(5 * var(--u) * var(--s)); color:var(--muted); }
.appts { margin-top:auto; padding-top:calc(2 * var(--u)); border-top:3px solid var(--accent); }
.appt { font-size:calc(4.4 * var(--u) * var(--s)); line-height:1.3; overflow-wrap:anywhere; }
.appt b { color:var(--hi); }
.appt.own b { color:inherit; }
.visit { display:inline-block; border-radius:.3em; padding:0 .4em; margin:0 .35em .12em 0; font-weight:700; background:var(--accent); color:var(--accent-text); }
.for { color:var(--muted); font-size:.8em; }
.job.due { background:var(--msg); color:var(--msg-text); border-radius:.3em; padding:.15em .3em; margin-bottom:.15em; font-weight:500; }
.job.due .for { color:inherit; }
.job.gone { color:var(--muted); }
.job.gone .visit { background:none; color:inherit; padding:0; }
.who { display:inline-block; border-radius:.3em; padding:0 .4em; margin-right:.35em; font-weight:700; box-shadow:0 0 0 1px #ffffff99; }
.appt .who { margin-bottom:.12em; }
.week { background:var(--week-bg); color:var(--week-text); display:flex; flex-direction:column; }
.week h2 { font-size:calc(4 * var(--u) * var(--s)); font-weight:500; margin:0 0 calc(1.5 * var(--u)); }
.day { padding:calc(1.3 * var(--u) * var(--s)) 0; border-top:1px solid var(--week-line); line-height:1.25; overflow-wrap:anywhere; }
.name { font-size:calc(2.5 * var(--u) * var(--s)); color:var(--week-muted); }
.food { font-size:calc(3.3 * var(--u) * var(--s)); font-weight:500; }
.small { font-size:calc(2.5 * var(--u) * var(--s)); color:var(--week-hi); }
.warn { font-size:calc(2.4 * var(--u)); color:var(--hi); padding-top:calc(1 * var(--u)); }
.board.tall { grid-template-columns:minmax(0,1fr); grid-template-rows:minmax(0,1.2fr) minmax(0,1fr); }
.tall .today, .tall .week { padding:calc(2 * var(--u)) calc(3.2 * var(--u)); }
.tall .now { font-size:calc(3.8 * var(--u) * var(--s)); }
.tall .date { font-size:calc(2.5 * var(--u) * var(--s)); margin-bottom:calc(1.5 * var(--u)); }
.tall .note { font-size:calc(3 * var(--u) * var(--s)); }
.tall .meal.next .dish { font-size:calc(5.8 * var(--u) * var(--s)); }
.tall .meal.later .dish { font-size:calc(4.2 * var(--u) * var(--s)); }
.tall .meal.past .slot { font-size:calc(1.9 * var(--u) * var(--s)); }
.tall .meal.past .dish { font-size:calc(2.8 * var(--u) * var(--s)); }
.tall .slot { font-size:calc(2.2 * var(--u) * var(--s)); }
.tall .dish { font-size:calc(5 * var(--u) * var(--s)); }
.tall .part { font-size:calc(3.1 * var(--u) * var(--s)); }
.tall .appt { font-size:calc(2.8 * var(--u) * var(--s)); }
.tall .week h2 { font-size:calc(2.6 * var(--u) * var(--s)); }
.tall .food { font-size:calc(2.2 * var(--u) * var(--s)); }
.tall .name, .tall .small { font-size:calc(1.8 * var(--u) * var(--s)); }
.solo { grid-template-columns:minmax(0,1fr) !important; grid-template-rows:minmax(0,1fr) !important; }
`;

class MealBoard extends HTMLElement {
  setConfig(config) {
    if (!config.meals) throw new Error("Set 'meals' to your meals calendar, e.g. calendar.meals");
    this._cfg = config;
    this._labels = mealNames(config);
    this._cals = (config.calendars || []).map((c) => (typeof c === "string" ? { entity: c } : c)).filter((c) => c?.entity);
    let n = 0;
    this._cals = this._cals.map((c) => (c.name ? { ...c, style: labelStyle(c.color, PEOPLE[n++ % PEOPLE.length]) } : c));
    this._data = this._data || {}; // kept, so changing a setting doesn't blank the screen
    this._failed = new Set();
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    if (this._hass) { if (this._shown) this._render(); this._load(); }
  }

  static getConfigElement() { return document.createElement("meal-board-settings"); }
  static getStubConfig(hass) {
    const messages = guess(hass, "message");
    return { meals: guess(hass, "meal") || "calendar.meals", ...(messages ? { messages } : {}) };
  }

  // Home Assistant sets this while the card is being edited.
  set preview(v) { this._preview = v; if (this._shown) this._render(); }

  set hass(hass) {
    const first = !this._hass;
    const old = this._hass;
    this._hass = hass;
    if (!this._cfg) return;
    if (first) { this._load(); return; }
    // A calendar just changed in Home Assistant, so refresh now rather than waiting.
    if (this._ids().some((id) => old.states?.[id] !== hass.states?.[id])) {
      clearTimeout(this._soon);
      this._soon = setTimeout(() => this._load(), 1000);
    }
  }

  _ids() {
    return [this._cfg.meals, ...this._cals.map((c) => c.entity), this._cfg.messages].filter(Boolean);
  }

  connectedCallback() {
    this._timer = setInterval(() => this._tick(), 5000);
    this._onResize = () => this._fit();
    window.addEventListener("resize", this._onResize);
    this._watch = new ResizeObserver(() => { if (this.clientWidth !== this._width) this._fit(); });
    this._watch.observe(this);
    document.fonts?.ready.then(this._onResize);
    if (this._hass && this._cfg) this._load();
  }

  disconnectedCallback() {
    clearInterval(this._timer);
    clearTimeout(this._soon);
    window.removeEventListener("resize", this._onResize);
    this._watch?.disconnect();
  }

  getCardSize() { return 12; }

  _tick() {
    // Redraw when the minute changes (clock, next meal). Refetch every minute or on a new day.
    if (!this._hass || !this._cfg) return;
    const now = new Date();
    const newDay = midnight(now).getTime() !== this._shown;
    if (this._shown && Math.floor(now / 60000) !== this._minute) this._render();
    if (newDay || now - (this._tried || 0) >= 55000) this._load();
    if (now - (this._seen || 0) >= 300000) this._checkIn();
  }

  // Tells Home Assistant this screen is alive, so it can warn you when it isn't.
  // Only the tablet's own login counts, so looking at the board on your phone doesn't.
  async _checkIn() {
    const { last_seen: seen, battery, tablet_user: name } = this._cfg;
    const user = this._hass.user;
    if (!seen || this._preview || !user) return;
    if (name ? user.name?.trim().toLowerCase() !== name.trim().toLowerCase() : user.is_admin) return;
    this._seen = Date.now();
    try {
      await this._hass.callService("input_datetime", "set_datetime", { entity_id: seen, timestamp: Math.floor(Date.now() / 1000) });
      const power = battery && navigator.getBattery ? await navigator.getBattery() : null;
      if (power) await this._hass.callService("input_number", "set_value", { entity_id: battery, value: Math.round(power.level * 100) });
    } catch (e) {
      this._seen = Date.now() - 240000; // try again in a minute
    }
  }

  async _load() {
    this._tried = Date.now();
    const start = midnight(new Date());
    const q = range(start, addDays(start, 7));
    await Promise.all(this._ids().map(async (id) => {
      try {
        this._data[id] = await this._hass.callApi("GET", `calendars/${id}${q}`);
        this._failed.delete(id);
      } catch (e) {
        this._failed.add(id); // keep showing the last good copy
      }
    }));
    this._render();
  }

  _parse(ev) {
    const allDay = !ev.start.dateTime;
    const at = (v) => (v.dateTime ? new Date(v.dateTime) : new Date(`${v.date}T00:00:00`));
    return { title: ev.summary || "(no title)", notes: ev.description || "", allDay, start: at(ev.start), end: at(ev.end || ev.start) };
  }

  _on(day, id) {
    const next = addDays(day, 1);
    return (this._data[id] || []).map((e) => this._parse(e)).filter((e) =>
      e.start < next && (e.end > day || (e.start >= day && e.start < next)));
  }

  _meals(day) {
    const slot = (e) => slotOf(this._labels.length, e.allDay, e.start.getHours());
    return this._on(day, this._cfg.meals)
      .map((e) => ({ title: e.title, slot: slot(e), t: e.start, end: e.end, allDay: e.allDay, info: readMeal({ summary: e.title, description: e.notes }) }))
      .sort((a, b) => a.slot - b.slot || a.t - b.t);
  }

  _appts(day) {
    const all = this._cals
      .flatMap((c) => this._on(day, c.entity).map((e) => ({ ...e, who: c.name ? [c] : [] })))
      .map((e) => ({ ...e, timed: !e.allDay && e.start >= day }))
      .sort((a, b) => a.timed - b.timed || a.start - b.start);
    // The same appointment in two calendars shows once, with both names.
    const seen = new Map();
    for (const e of all) {
      const key = `${e.title.trim().toLowerCase()}|${+e.start}|${e.allDay}`;
      const had = seen.get(key);
      if (had) had.who.push(...e.who.filter((c) => !had.who.some((x) => x.name === c.name)));
      else seen.set(key, e);
    }
    return [...seen.values()];
  }

  _time(d) {
    return this._cfg.clock_24h
      ? d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })
      : d.toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true });
  }

  _part(d) {
    const h = d.getHours();
    return h < 5 ? "early morning" : h < 12 ? "morning" : h < 17 ? "afternoon" : h < 21 ? "evening" : "night";
  }

  _apptText(e) {
    const who = e.who.map((c) => `<span class="who" style="${c.style}">${esc(c.name)}</span>`).join("");
    return `${who}${e.timed ? `<b>${this._time(e.start)}</b> ` : ""}${esc(e.title)}`;
  }

  _render() {
    const now = new Date();
    const today = midnight(now);
    this._shown = today.getTime();
    this._minute = Math.floor(now / 60000);
    const meals = this._meals(today);
    const appts = this._appts(today);
    const day = `${today.toLocaleDateString("en-GB", { weekday: "long" })} ${this._part(now)}`;
    const date = today.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

    // The first meal that hasn't finished is the big one.
    const next = meals.findIndex((m) => m.allDay || m.end > now);
    const mealHtml = meals.length ? meals.map((m, i) => {
      const past = !m.allDay && m.end <= now;
      const cls = i === next ? "next" : past ? "past" : "later";
      const when = m.allDay ? "" : `, ${this._time(m.t)}`;
      const lead = i !== next ? "" : !m.allDay && m.t <= now ? "Now: " : "Next: ";
      const i_ = m.info;
      const parts = past ? [] : [...i_.fields.map(([name, value]) => ({ name, value })),
        ...[whoLine(i_), i_.out && !/^out for /i.test(m.title) ? "Not eating at home" : "", ...i_.other].filter(Boolean).map((value) => ({ name: "", value }))];
      return `<div class="meal ${cls}"><div class="slot">${lead}${esc(this._labels[m.slot])}${when}</div><div class="dish">${esc(m.title)}</div>${parts.map((x) => `<div class="part">${x.name ? `<span>${esc(x.name)}:</span> ` : ""}${esc(x.value)}</div>`).join("")}</div>`;
    }).join("") : `<div class="none">No meals planned today</div>`;

    const notes = this._cfg.messages
      ? (this._data[this._cfg.messages] || []).map((e) => this._parse(e))
        .filter((e) => e.start <= now && e.end > now).sort((a, b) => b.start - a.start)
      : [];
    const noteHtml = notes.map((e) => `<div class="note">${esc(e.title)}</div>`).join("");

    // Jobs for today: today's own, plus tomorrow's "day before" ones.
    const jobs = [[meals, false, "today's"], [this._meals(addDays(today, 1)), true, "tomorrow's"]].flatMap(([list, before, day]) =>
      list.flatMap((m) => m.info.notes.filter((n) => n.before === before && (!n.at || this._cfg.show_carers !== false))
        .map((n) => ({ ...n, meal: `${day} ${this._labels[m.slot].toLowerCase()}` }))))
      .sort((a, b) => (a.at || "00").localeCompare(b.at || "00"));
    const mins = now.getHours() * 60 + now.getMinutes();
    const jobHtml = jobs.map((n) => {
      if (!n.at) return `<div class="appt"><b>For ${esc(n.meal)}:</b> ${esc(n.text)}</div>`;
      const [h, min] = n.at.split(":").map(Number), gap = mins - (h * 60 + min);
      // Stands out from half an hour before the visit until 90 minutes after, then fades.
      const cls = gap >= -30 && gap <= 90 ? " due" : gap > 90 ? " gone" : "";
      return `<div class="appt job${cls}"><span class="visit">${esc(visitName(n.at))}</span>${esc(n.text)} <span class="for">(${esc(n.meal)})</span></div>`;
    });
    const rows = [...jobHtml, ...appts.map((e) => `<div class="appt${e.who.length ? " own" : ""}">${this._apptText(e)}</div>`)];
    const apptHtml = rows.length ? `<div class="appts">${rows.join("")}</div>` : "";
    const warn = this._failed.size
      ? `<div class="warn">Not up to date. Could not read: ${esc([...this._failed].join(", "))}</div>` : "";

    let week = "";
    for (let i = 1; i < 7; i++) {
      const d = addDays(today, i);
      const m = this._meals(d);
      const food = m.length ? m.map((x) => `${m.length < this._labels.length ? `${esc(this._labels[x.slot])}: ` : ""}${esc(x.title)}`).join(" · ") : "–";
      const a = this._appts(d).map((e) => `<div class="small">${this._apptText(e)}</div>`).join("");
      week += `<div class="day"><div class="name">${i === 1 ? "Tomorrow" : d.toLocaleDateString("en-GB", { weekday: "long" })}</div><div class="food">${food}</div>${a}</div>`;
    }

    this.shadowRoot.innerHTML = `<style>${CSS}</style>
      <div class="board${this._cfg.show_week === false ? " solo" : ""}" style="${esc(lookStyle(this._cfg, isNight(this._cfg, now)))};--top:${this._cfg.hide_header ? "0px" : "var(--header-height,56px)"}">
        <div class="today"><div class="now">${day}${this._cfg.show_clock === false ? "" : `, ${this._time(now)}`}</div><div class="date">${date}</div>${noteHtml}${mealHtml}${apptHtml}${warn}</div>
        ${this._cfg.show_week === false ? "" : `<div class="week"><h2>This week</h2>${week}</div>`}
      </div>`;
    this._fit();
  }

  _fit() {
    const board = this.shadowRoot?.querySelector(".board");
    if (!board) return;
    // Size text from the card's own height, so the preview is a true miniature.
    this._width = this.clientWidth;
    board.style.height = this._preview ? `${Math.round(this._width * 0.625)}px` : "";
    board.style.setProperty("--u", `${board.clientHeight / 100}px`);
    board.classList.toggle("tall", board.clientHeight > board.clientWidth);
    // Start at the chosen size, and shrink only if a busy day would not fit.
    for (const [q, size] of [[".today", this._cfg.text_size], [".week", this._cfg.week_size]]) {
      const el = board.querySelector(q);
      if (!el) continue;
      let s = pct(size);
      el.style.setProperty("--s", s);
      while (el.scrollHeight > el.clientHeight + 1 && s > 0.35) {
        s -= 0.03;
        el.style.setProperty("--s", s);
      }
    }
  }
}

/* Meal Editor: plan a whole week on one page. Keep it on your own dashboard.
 *
 * type: custom:meal-editor
 * meals: calendar.meals
 * labels: [Lunch, Tea]                          (optional, same as the board)
 * times: ["12:00", "18:00"]                     (optional, used for new meals)
 * ingredients: todo.meal_ingredients            (optional, remembers what each dish needs)
 * shopping: todo.shopping_list                  (optional, where the week's shopping goes)
 * calendars: [calendar.family]                  (optional, appointments on the printed week)
 * fields: [[Pudding], [Extras, Pudding]]        (optional, boxes under each main)
 * visits: ["15:00", "19:00"]                    (optional, when carers come)
 * stock: todo.meal_stock                        (optional, freezer, fridge and cupboard)
 * log: todo.meal_changes                        (optional, keeps a list of who changed what)
 */
const EDIT_CSS = `
:host { display:block; }
* { box-sizing:border-box; }
.ed { background:#fbf7ee; color:#1d2a26; font-family:Roboto,"Segoe UI",Arial,sans-serif; padding:12px; min-height:100%; }
.bar { display:flex; align-items:center; gap:8px; margin-bottom:12px; }
.bar h2 { flex:1; font-size:20px; font-weight:500; margin:0; text-align:center; }
button { font:inherit; font-size:16px; min-height:44px; padding:0 14px; border-radius:8px; border:1px solid #1f5c4a; background:transparent; color:#1f5c4a; cursor:pointer; }
button:focus-visible, input:focus-visible { outline:3px solid #a03c12; outline-offset:1px; }
button:disabled { opacity:.5; cursor:default; }
.main-btn { background:#1f5c4a; color:#fff; font-weight:500; }
.days { display:grid; grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr)); gap:12px; }
.day { background:#fff; border-radius:10px; padding:12px; }
.day.past { background:#f1ede3; }
.day h3 { margin:0 0 6px; font-size:18px; font-weight:500; color:#1f5c4a; }
.meal + .meal { margin-top:14px; }
.top { display:flex; justify-content:space-between; align-items:center; min-height:32px; }
.top b { font-weight:500; }
.top button { border:0; min-height:32px; padding:0 6px; font-size:14px; }
.hint { font-size:14px; color:#4d5c56; }
.row { display:flex; align-items:center; gap:8px; }
.row span { flex:0 0 64px; font-size:14px; color:#4d5c56; }
input { flex:1; min-width:0; font:inherit; font-size:16px; height:44px; padding:0 10px; margin-bottom:6px; border:1px solid #87958f; border-radius:8px; background:#fff; color:#1d2a26; }
input.main { font-weight:500; }
input::placeholder { color:#66736d; }
.changed input, .changed select { border-color:#1f5c4a; }
.changed .main { border-width:2px; }
.bad input.main { border-color:#a03c12; border-width:2px; }
.tools { display:flex; flex-wrap:wrap; gap:8px; margin-bottom:12px; }
.tools button { flex:1 1 40%; }
select { font:inherit; font-size:16px; height:44px; padding:0 8px; border:1px solid #87958f; border-radius:8px; background:#fff; color:#1d2a26; min-width:0; }
select:focus-visible, summary:focus-visible { outline:3px solid #a03c12; outline-offset:1px; }
.had:not(:empty) { margin:-2px 0 6px 72px; }
.meal details { margin-top:2px; }
.meal summary { min-height:40px; display:flex; align-items:center; cursor:pointer; font-size:15px; color:#1f5c4a; }
.meal summary::before { content:"+"; width:1.2em; font-weight:700; }
.meal details[open] summary::before { content:"–"; }
.meal summary b { font-weight:500; color:#1d2a26; }
.check { display:flex; align-items:center; gap:10px; min-height:44px; }
.check input, .tick input { flex:0 0 22px; width:22px; height:22px; margin:0; accent-color:#1f5c4a; }
.pair { display:flex; gap:8px; margin-bottom:8px; }
.pair input { margin:0; }
.note-row { border-left:3px solid #1f5c4a; padding-left:8px; margin-bottom:8px; }
.note-row > select { width:100%; margin-bottom:6px; }
.top .put { border:1px solid #1f5c4a; min-height:40px; }
.moving { outline:2px dashed #a03c12; outline-offset:4px; border-radius:4px; }
.light { font-size:20px; font-weight:500; margin:8px 0; }
.light::before { content:""; display:inline-block; width:.7em; height:.7em; border-radius:50%; margin-right:.5em; background:#a03c12; }
.light.on::before { background:#2e8b57; }
.mini { border:6px solid #1d2a26; border-radius:12px; overflow:hidden; }
.change { background:#fff; padding:10px 12px; border-bottom:1px solid #e4dfd3; overflow-wrap:anywhere; }
.change b { font-weight:500; }
.change button { float:right; margin-left:12px; }
.change::after { content:""; display:block; clear:both; }
.addstock { background:#fff; border-radius:10px; padding:12px; margin-bottom:8px; }
.addstock > input { width:100%; }
.addstock .pair { margin:0; }
.addstock [name=have] { flex:0 1 80px; }
.addstock .main-btn { flex:1; }
.item-row { background:#fff; padding:8px 12px; border-bottom:1px solid #e4dfd3; }
.count { display:flex; align-items:center; gap:8px; }
.count > div { flex:1; min-width:0; overflow-wrap:anywhere; }
.count b { font-weight:500; }
.count button { width:44px; padding:0; font-size:22px; }
.count output { min-width:32px; text-align:center; font-size:20px; font-weight:500; }
.warn { color:#a03c12; font-size:14px; font-weight:500; }
.item-row summary { min-height:36px; display:inline-flex; align-items:center; font-size:14px; color:#1f5c4a; cursor:pointer; }
.item-row .row { margin-bottom:6px; }
.item-row .row span { flex-basis:100px; }
.item-row .row input { margin:0; }
.item-row .row select { flex:1; }
.why { display:block; }
.kinds { display:flex; gap:8px; margin-bottom:12px; }
.kinds button { flex:1; }
.kinds [aria-pressed=true] { background:#1f5c4a; color:#fff; }
.adddish { display:flex; gap:8px; }
.field { display:block; font-size:14px; color:#4d5c56; margin-bottom:8px; }
.field textarea { display:block; width:100%; font:inherit; font-size:16px; padding:10px; margin-top:4px; border:1px solid #87958f; border-radius:8px; background:#fff; color:#1d2a26; resize:vertical; }
.field .pair { margin:4px 0 0; }
.item-row b { font-weight:500; overflow-wrap:anywhere; }
.count .wide { width:auto; padding:0 14px; font-size:16px; }
.shop h4 { margin:14px 0 4px; font-size:16px; font-weight:500; }
.got label { text-decoration:line-through; color:#5b6964; }
.dish { background:#fff; border-radius:10px; padding:4px 12px; margin-bottom:8px; }
.dish summary { min-height:44px; display:flex; align-items:center; gap:8px; cursor:pointer; }
.dish summary b { flex:1; font-weight:500; overflow-wrap:anywhere; }
.dish summary:focus-visible, textarea:focus-visible { outline:3px solid #a03c12; outline-offset:1px; }
.dish textarea { display:block; width:100%; font:inherit; font-size:16px; padding:10px; margin:4px 0 12px; border:1px solid #87958f; border-radius:8px; background:#fff; color:#1d2a26; resize:vertical; }
.shop h3 { font-size:18px; font-weight:500; color:#1f5c4a; margin:16px 0 8px; }
.shop { max-width:640px; margin:0 auto; }
.tick { display:flex; align-items:center; gap:12px; min-height:44px; background:#fff; padding:4px 12px; border-bottom:1px solid #e4dfd3; overflow-wrap:anywhere; }
.tick label { flex:1; display:flex; align-items:center; gap:12px; min-height:44px; min-width:0; }
.tick select { flex:0 1 130px; font-size:14px; border-color:transparent; color:#4d5c56; }
.foot { position:sticky; bottom:0; display:flex; gap:8px; align-items:center; flex-wrap:wrap; background:#fbf7ee; padding:12px 0; margin-top:4px; }
.msg { flex:1 1 180px; font-size:15px; }
.msg:empty { display:none; }
.foot button { flex:1 1 auto; }
@media (max-width:600px) { .msg { flex-basis:100%; } }
.msg.err { color:#a03c12; }`;

class MealEditor extends HTMLElement {
  setConfig(config) {
    if (!config.meals) throw new Error("Set 'meals' to your meals calendar, e.g. calendar.meals");
    this._cfg = config;
    this._labels = mealNames(config);
    const three = this._labels.length === 3;
    this._times = config.times || (three ? ["08:00", "12:00", "18:00"] : ["12:00", "18:00"]);
    this._fields = (config.fields || (three ? [[], ["Pudding"], ["Extras", "Pudding"]] : [["Pudding"], ["Extras", "Pudding"]]))
      .map((l) => l.filter((f) => f.toLowerCase() !== "prep")); // prep is now a note
    this._visits = visitTimes(config);
    this._edits = this._edits || {}; // "2026-12-28|0" -> meal; survives changing week
    this._saved = {};
    this._history = this._history || {};
    this._shown = this._shown || new Set(); // meals with their details open
    this._stash = {};
    this._monday = this._monday || this._mondayOf(new Date());
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    if (this._hass) this._open();
  }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (this._mini) this._mini.hass = hass;
    if (first && this._cfg) this._open();
  }

  getCardSize() { return 12; }

  static getConfigElement() { return document.createElement("meal-editor-settings"); }
  static getStubConfig(hass) { return { meals: guess(hass, "meal") || "calendar.meals" }; }

  _mondayOf(d) { return addDays(midnight(d), -((d.getDay() + 6) % 7)); }
  _keys(monday) {
    return Array.from({ length: 7 }, (_, i) => this._labels.map((_l, s) => `${ymd(addDays(monday, i))}|${s}`)).flat();
  }
  _day(key) { return new Date(`${key.split("|")[0]}T00:00:00`); }
  _name(key, style = "long") {
    const date = this._day(key).toLocaleDateString("en-GB", style === "long" ? { weekday: "long" } : { weekday: "short", day: "numeric", month: "short" });
    return `${date} ${this._labels[+key.split("|")[1]].toLowerCase()}`;
  }

  async _open() {
    this._loadHistory();
    await this._load();
  }

  async _fetch(from, to) {
    const list = await this._hass.callApi("GET", `calendars/${this._cfg.meals}${range(from, to)}`);
    const out = {};
    for (const ev of list) {
      const allDay = !ev.start.dateTime;
      const at = allDay ? new Date(`${ev.start.date}T00:00:00`) : new Date(ev.start.dateTime);
      if (at < from || at >= to) continue;
      const key = `${ymd(at)}|${slotOf(this._labels.length, allDay, at.getHours())}`;
      (out[key] = out[key] || []).push(ev);
    }
    return out;
  }

  async _loadHistory() {
    // The last 12 weeks give suggestions and "last had".
    try {
      const now = midnight(new Date());
      const past = await this._fetch(addDays(now, -84), addDays(now, 28));
      for (const [k, evs] of Object.entries(past)) if (!(k in this._saved)) this._history[k] = this._glance(readMeal(evs[0]));
      if (this._cfg.ingredients) await this._readBook();
      this._drawIdeas();
      if (!this._busy && this._ready) this._status(this._lastMsg, this._lastErr);
    } catch (e) { /* suggestions are optional */ }
  }

  _glance(m) { return { title: m.title.trim(), out: m.out, fields: m.fields.filter((f) => f[1].trim()) }; }

  // dish -> sorted list of the days it's on, using unsaved changes too
  _when() {
    const all = { ...this._history };
    for (const [k, m] of Object.entries(this._edits)) all[k] = m;
    const out = new Map();
    for (const k of Object.keys(all).sort()) {
      const t = this._proper("Main", all[k].title).toLowerCase();
      if (t && !all[k].out) (out.get(t) || out.set(t, []).get(t)).push(k);
    }
    return out;
  }

  _lastHad(key, meal, when) {
    const t = this._proper("Main", meal.title).toLowerCase();
    if (!t || meal.out) return "";
    const days = (k) => Math.round((this._day(key) - this._day(k)) / DAY);
    const list = when.get(t) || [];
    const before = list.filter((k) => k < key).pop();
    const after = list.find((k) => k > key && days(k) >= -14);
    const f = (k) => this._day(k).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
    const out = [];
    if (before) {
      const n = days(before);
      out.push(`${this._day(before) < midnight(new Date()) ? "Last had" : "Also"} ${n === 0 ? "the same day" : `${f(before)}, ${n} day${n > 1 ? "s" : ""} before`}.`);
    }
    if (after) out.push(`Also ${days(after) === 0 ? "later that day" : f(after)}.`);
    return out.join(" ");
  }

  /* ----- Dishes: what gets suggested for mains, puddings and extras. ----- */
  _kinds() { return ["Main", ...new Set(this._fields.flat())]; }
  // The current name of a dish that has been renamed.
  _proper(kind, name) { return this._known?.alias.get(`${kind.toLowerCase()}|${name.trim().toLowerCase()}`) || name.trim(); }

  _catalog(kind) {
    const k = kind.toLowerCase(), out = new Map(), today = `${ymd(new Date())}|9`;
    const put = (name) => { const key = name.toLowerCase(); if (!out.has(key)) out.set(key, { key, name, last: "", times: 0 }); return out.get(key); };
    for (const name of this._known?.list.get(k)?.values() || []) put(name);
    for (const [when, h] of Object.entries(this._history).sort()) {
      if (h.out) continue;
      const names = k === "main" ? [h.title] : h.fields.filter((f) => f[0].toLowerCase() === k).map((f) => f[1]);
      for (const n of names.map((x) => this._proper(kind, x)).filter(Boolean)) {
        const d = put(n);
        if (when <= today) { d.last = when; d.times++; }
      }
    }
    return [...out.values()].map((d) => ({ ...d, hidden: !!this._known?.hidden.has(`${k}|${d.key}`) })).sort((a, b) => a.name.localeCompare(b.name));
  }

  _ago(k) { const n = Math.round((midnight(new Date()) - this._day(k)) / DAY); return n ? `${n} day${n > 1 ? "s" : ""} ago` : "today"; }

  _drawIdeas() {
    this._kinds().forEach((kind, i) => {
      const el = this.shadowRoot.querySelector(`#ideas-${i}`);
      if (el) el.innerHTML = this._catalog(kind).filter((d) => !d.hidden).map((d) => `<option value="${esc(d.name)}">${d.last ? `Last had ${this._ago(d.last)}` : ""}</option>`).join("");
    });
  }

  _readKnown() {
    const known = { list: new Map(), hidden: new Set(), alias: new Map() };
    for (const l of (this._book[DISH_ITEM]?.description || "").split("\n")) {
      const x = /^([+\->]) ([^:]+): (.+)$/.exec(l.trim());
      if (!x) continue;
      const k = x[2].toLowerCase();
      if (x[1] === "+") { if (!known.list.has(k)) known.list.set(k, new Map()); known.list.get(k).set(x[3].toLowerCase(), x[3]); }
      if (x[1] === "-") known.hidden.add(`${k}|${x[3].toLowerCase()}`);
      const to = x[3].split(" => ");
      if (x[1] === ">" && to.length === 2) known.alias.set(`${k}|${to[0].toLowerCase()}`, to[1]);
    }
    this._known = known;
  }

  // Reads the list fresh, makes one change, and saves it only if something changed.
  async _changeKnown(change) {
    await this._readBook();
    change?.(this._known);
    // Remember everything used lately, so it's still listed after it drops out of the last 12 weeks.
    for (const kind of this._kinds()) {
      const k = kind.toLowerCase();
      if (!this._known.list.has(k)) this._known.list.set(k, new Map());
      for (const d of this._catalog(kind)) if (!this._known.list.get(k).has(d.key)) this._known.list.get(k).set(d.key, d.name);
    }
    const { list, hidden, alias } = this._known;
    const cut = (x) => { const i = x.indexOf("|"); return `${x.slice(0, i)}: ${x.slice(i + 1)}`; };
    const text = [...[...list].flatMap(([k, m]) => [...m.values()].map((n) => `+ ${k}: ${n}`)), ...[...hidden].map((x) => `- ${cut(x)}`), ...[...alias].map(([x, to]) => `> ${cut(x)} => ${to}`)].join("\n");
    if (text !== (this._book[DISH_ITEM]?.description || "").trim()) await this._saveBook(DISH_ITEM, text);
  }

  async _do_dishes() {
    await this._saving;
    try { await this._changeKnown(); } catch (e) { this._status("Couldn't read the dish list. Try again.", true); return; }
    this._kind = this._kind || "Main";
    this._openDish = null;
    const root = this._page(`<div class="shop"><div class="bar"><button data-act="render">Back</button><h2>Dishes</h2></div>
      <div class="kinds" role="group" aria-label="Type of dish"></div>
      <form class="adddish"><input name="find" type="search" maxlength="80" autocomplete="off"><button class="main-btn">Add</button></form>
      <div class="msg" role="status"></div><div class="dishes"></div>
      <p class="hint">Removing a dish only stops it being suggested. Meals already planned stay as they are.</p></div>`);
    root.querySelector("form").addEventListener("submit", (e) => { e.preventDefault(); this._addDish(e.target.elements.find); });
    root.querySelector("[name=find]").addEventListener("input", () => this._drawDishes());
    root.addEventListener("change", (e) => {
      if (e.target.localName !== "textarea") return;
      const key = e.target.closest(".item-row").dataset.key, text = e.target.value;
      this._dishJob(async () => {
        const d = this._catalog(this._kind).find((x) => x.key === key);
        await this._saveBook(d.name, text.split("\n").map((x) => x.trim()).filter(Boolean).join("\n"));
        return `Saved ingredients for ${d.name}.`;
      }, false);
    });
    root.addEventListener("toggle", (e) => { const row = e.target.closest?.(".item-row"); if (row && e.target.open) this._openDish = row.dataset.key; }, true);
    this._drawDishes();
  }

  _drawDishes() {
    const box = this.shadowRoot.querySelector(".dishes");
    if (!box) return;
    const kind = this._kind, find = this.shadowRoot.querySelector("[name=find]");
    this.shadowRoot.querySelector(".kinds").innerHTML = this._kinds().map((k) => `<button data-act="kind" data-kind="${esc(k)}" aria-pressed="${k === kind}">${esc(k)}</button>`).join("");
    find.placeholder = `Find or add: ${kind.toLowerCase()}`;
    find.setAttribute("aria-label", find.placeholder);
    const q = find.value.trim().toLowerCase();
    const all = this._catalog(kind).filter((d) => !q || d.key.includes(q));
    const shown = all.filter((d) => !d.hidden), hidden = all.filter((d) => d.hidden);
    box.innerHTML = `<h4>Suggested (${shown.length})</h4>${shown.map((d) => {
      const n = this._lines(d.key).length;
      const about = [d.last ? `Last had ${this._ago(d.last)}` : "Not had in the last 12 weeks", d.times > 1 ? `${d.times} times` : "", n ? `${n} ingredient${n > 1 ? "s" : ""}` : ""].filter(Boolean).join(", ");
      return `<div class="item-row" data-key="${esc(d.key)}"><b>${esc(d.name)}</b><div class="hint">${about}</div>
        <details${this._openDish === d.key ? " open" : ""}><summary>Edit</summary>
          <label class="field">Name<div class="pair"><input data-name maxlength="80" value="${esc(d.name)}"><button data-act="rename">Rename</button></div></label>
          <label class="field">Ingredients, one per line<textarea rows="4">${esc(this._lines(d.key).join("\n"))}</textarea></label>
          <button data-act="hide">Remove from suggestions</button></details></div>`;
    }).join("") || `<p>${q ? "Nothing matches. Tap Add to add it." : "Nothing here yet."}</p>`}
    ${hidden.length ? `<h4>Removed (${hidden.length})</h4>${hidden.map((d) => `<div class="item-row count" data-key="${esc(d.key)}"><div>${esc(d.name)}</div><button class="wide" data-act="unhide">Put back</button></div>`).join("")}` : ""}`;
  }

  _dishJob(job, redraw = true) {
    return this._queue(async () => {
      try { const said = await job(); if (redraw) this._drawDishes(); this._shopSay(said); } catch (e) { this._shopSay(`That didn't save (${e?.message || "connection problem"}). Try again.`, true); }
    });
  }

  _do_kind(b) { this._kind = b.dataset.kind; this._openDish = null; this.shadowRoot.querySelector("[name=find]").value = ""; this._shopSay(""); this._drawDishes(); }

  _do_hide(b) { this._setHidden(b, true); }
  _do_unhide(b) { this._setHidden(b, false); }
  _setHidden(b, hide) {
    const key = b.closest(".item-row").dataset.key, kind = this._kind;
    const name = this._catalog(kind).find((d) => d.key === key).name;
    b.disabled = true;
    this._dishJob(async () => {
      await this._changeKnown((k) => k.hidden[hide ? "add" : "delete"](`${kind.toLowerCase()}|${key}`));
      return hide ? `${name} won't be suggested any more.` : `${name} is back.`;
    });
  }

  _addDish(input) {
    const name = input.value.trim().replace(/\s+/g, " "), kind = this._kind, k = kind.toLowerCase(), key = name.toLowerCase();
    if (!name) return;
    if (name.includes(" => ")) { this._shopSay("Please leave out the => sign.", true); return; }
    const had = this._catalog(kind).find((d) => d.key === key);
    if (had && !had.hidden) { this._shopSay(`${had.name} is already there.`); return; }
    this._dishJob(async () => {
      await this._changeKnown((x) => {
        if (!x.list.has(k)) x.list.set(k, new Map());
        x.list.get(k).set(key, name); x.hidden.delete(`${k}|${key}`); x.alias.delete(`${k}|${key}`);
      });
      input.value = ""; this._openDish = key;
      return `Added ${name}.`;
    });
  }

  _do_rename(b) {
    const row = b.closest(".item-row"), old = row.dataset.key, kind = this._kind, k = kind.toLowerCase();
    const name = row.querySelector("[data-name]").value.trim().replace(/\s+/g, " "), key = name.toLowerCase();
    const was = this._catalog(kind).find((d) => d.key === old).name;
    if (!name || name === was) { this._shopSay(name ? "Type the new name first." : "It needs a name.", true); return; }
    if (name.includes(" => ")) { this._shopSay("Please leave out the => sign.", true); return; }
    const merged = key !== old && this._catalog(kind).some((d) => d.key === key);
    b.disabled = true;
    this._dishJob(async () => {
      await this._changeKnown((x) => {
        for (const [from, to] of x.alias) if (from.startsWith(`${k}|`) && to.toLowerCase() === old) x.alias.set(from, name);
        x.alias.delete(`${k}|${key}`);
        x.alias.set(`${k}|${old}`, name);
        x.list.get(k)?.delete(old);
        if (!x.list.has(k)) x.list.set(k, new Map());
        x.list.get(k).set(key, name);
        x.hidden.delete(`${k}|${old}`); x.hidden.delete(`${k}|${key}`);
      });
      // Its ingredients follow, unless the new name has its own.
      const item = this._book[old];
      if (item && (key === old || !this._book[key])) {
        await this._hass.callService("todo", "update_item", { entity_id: this._cfg.ingredients, item: item.uid, rename: name });
        await this._readBook();
      }
      this._openDish = key;
      const n = await this._renamePlanned(kind, old, name);
      return `${merged ? `Merged ${was} into ${name}` : `Renamed to ${name}`}.${n ? ` ${n} planned meal${n > 1 ? "s" : ""} will change too: go Back and tap Save.` : ""}`;
    });
  }

  // Meals still to come get the new name as unsaved changes, so they can be checked, logged and undone.
  async _renamePlanned(kind, old, name) {
    const today = midnight(new Date()), found = await this._fetch(today, addDays(today, 60));
    let n = 0;
    for (const key of new Set([...Object.keys(found), ...Object.keys(this._edits)])) {
      if (key < ymd(today)) continue;
      if (found[key]) this._saved[key] = found[key];
      const m = this._current(key), hit = (v) => v.trim().toLowerCase() === old;
      if (m.out) continue;
      const next = kind === "Main" ? { ...m, title: hit(m.title) ? name : m.title }
        : { ...m, fields: m.fields.map((f) => (f[0].toLowerCase() === kind.toLowerCase() && hit(f[1]) ? [f[0], name] : f)) };
      if (JSON.stringify(next) !== JSON.stringify(m)) { this._setEdit(key, next); if (this._edits[key]) n++; }
    }
    return n;
  }

  async _load(message) {
    const week = this._monday;
    this._ready = false;
    try {
      const got = await this._fetch(week, addDays(week, 7));
      if (week !== this._monday) return; // moved on to another week meanwhile
      for (const k of this._keys(week)) {
        delete this._saved[k]; delete this._history[k];
        if (got[k]) { this._saved[k] = got[k]; this._history[k] = this._glance(readMeal(got[k][0])); }
      }
      this._ready = true;
      this._render(message);
    } catch (e) {
      if (week !== this._monday) return;
      this._render("Couldn't read the meals calendar. Check your connection, then tap Reload.", true);
    }
  }

  _outTitle(key) { return `Out for ${this._labels[+key.split("|")[1]].toLowerCase()}`; }
  _original(key) { return readMeal((this._saved[key] || [])[0]); }
  _current(key) { return this._edits[key] || this._original(key); }
  _norm(key, m) {
    return JSON.stringify([m.title.trim() || (m.out ? this._outTitle(key) : ""), m.out,
      m.fields.filter((f) => f[1].trim()).map((f) => [f[0].toLowerCase(), f[1].trim()]).sort(),
      m.who.trim(), m.who.trim() ? m.how : "", m.notes.filter((n) => n.text.trim()).map((n) => [n.at, n.before, n.text.trim()]), m.other]);
  }
  _setEdit(key, m) {
    if (this._norm(key, m) === this._norm(key, this._original(key))) delete this._edits[key]; else this._edits[key] = m;
  }

  _fieldNames(key, m) {
    const own = this._fields[+key.split("|")[1]] || [];
    const has = (f) => own.some((x) => x.toLowerCase() === f.toLowerCase());
    return [...own, ...m.fields.filter((f) => f[1] && !has(f[0])).map((f) => f[0])];
  }
  _value(m, name) { return m.fields.filter((f) => f[0].toLowerCase() === name.toLowerCase()).map((f) => f[1]).filter(Boolean).join(", "); }

  _mealHtml(key, when) {
    const m = this._current(key);
    const evs = this._saved[key] || [];
    const label = this._labels[+key.split("|")[1]], name = this._name(key);
    const row = (text, input) => `<label class="row"><span>${esc(text)}</span>${input}</label>`;
    const hints = [evs[0]?.recurrence_id || evs[0]?.rrule ? "Repeats. Changes here affect this day only." : "",
      evs.length > 1 ? `${evs.length - 1} more in the calendar at this meal.` : ""].filter(Boolean).join(" ");
    const summary = [m.out ? "not at home" : "", m.who ? `${m.who} ${m.how.toLowerCase()}` : "", m.notes.length ? `${m.notes.length} note${m.notes.length > 1 ? "s" : ""}` : ""].filter(Boolean).join(", ");
    const open = this._shown.has(key);
    const times = [...new Set([...this._visits, ...m.notes.map((n) => n.at).filter(Boolean)])].sort();
    const options = (n) => [...times.flatMap((t) => [[t, 0, visitName(t)], [t, 1, `${visitName(t)}, day before`]]), ["", 1, "Anyone, day before"]]
      .map(([t, b, text]) => `<option value="${t}|${b}"${n.at === t && +n.before === b ? " selected" : ""}>${esc(text)}</option>`).join("");
    const food = this._fieldNames(key, m).map((f) => this._value(m, f)).filter(Boolean);
    const ideas = [...(m.title && !m.out ? [`Take the ${m.title} out of the freezer`, `Prepare the ${m.title}`, `Warm up the ${m.title}`] : []), ...food.map((f) => `Serve the ${f}`), ...food.map((f) => `Take the ${f} out of the freezer`)];
    const moving = this._moving;
    const has = !blankMeal(m);
    const move = moving === key ? `<button data-act="nomove">Cancel move</button>`
      : moving ? `<button class="put" data-act="put" aria-label="${has ? "Swap with" : "Move to"} ${esc(name)}">${has ? "Swap here" : "Put here"}</button>`
        : `${has ? `<button data-act="move" aria-label="Move ${esc(name)}">Move</button><button data-act="clear" aria-label="Clear ${esc(name)}">Clear</button>` : ""}`;
    return `<div class="top"><b>${esc(label)}</b><span>${move}</span></div>
      ${row("Main", `<input class="main" data-f="title" list="ideas-0" aria-label="${esc(name)} main" placeholder="${m.out ? esc(this._outTitle(key)) : ""}" value="${esc(m.title)}">`)}
      <div class="hint had">${esc(this._lastHad(key, m, when))}</div>
      ${this._fieldNames(key, m).map((f) => row(f, `<input data-field="${esc(f)}" list="ideas-${this._kinds().findIndex((k) => k.toLowerCase() === f.toLowerCase())}" aria-label="${esc(name)} ${esc(f)}" value="${esc(this._value(m, f))}">`)).join("")}
      <details${open ? " open" : ""}><summary>${summary ? `<b>${esc(summary[0].toUpperCase() + summary.slice(1))}</b>` : "Carer notes, who's cooking, eating out"}</summary>
        <label class="check"><input type="checkbox" data-f="out"${m.out ? " checked" : ""}>Not eating at home</label>
        <div class="pair"><select data-f="how" aria-label="${esc(name)} cooking or bringing">${["Cooking", "Bringing"].map((h) => `<option${m.how === h ? " selected" : ""}>${h}</option>`).join("")}</select>
          <input data-f="who" list="people" placeholder="Who?" aria-label="${esc(name)} who is cooking or bringing it" value="${esc(m.who)}"></div>
        ${m.notes.map((n, i) => `<div class="note-row"><select aria-label="${esc(name)} note ${i + 1} for">${options(n)}</select>
          <div class="pair"><input data-note list="n-${key.replace("|", "-")}" placeholder="What to do" aria-label="${esc(name)} note ${i + 1}" value="${esc(n.text)}"><button data-act="unnote" data-i="${i}" aria-label="Remove note ${i + 1}">Remove</button></div></div>`).join("")}
        <datalist id="n-${key.replace("|", "-")}">${ideas.map((t) => `<option value="${esc(t)}"></option>`).join("")}</datalist>
        <button data-act="note">Add a note</button></details>
      ${hints ? `<div class="hint">${hints}</div>` : ""}`;
  }

  _redraw(key) {
    const box = this.shadowRoot.querySelector(`.meal[data-key="${key}"]`);
    if (box) box.innerHTML = this._mealHtml(key, this._when());
    this._status();
  }

  _collect(box) {
    const prev = this._current(box.dataset.key);
    const v = (n) => box.querySelector(`[data-f=${n}]`);
    return { ...prev, title: v("title").value, out: v("out").checked, who: v("who").value, how: v("how").value,
      fields: [...box.querySelectorAll("[data-field]")].map((x) => [x.dataset.field, x.value]),
      notes: [...box.querySelectorAll(".note-row")].map((r) => {
        const [at, b] = r.querySelector("select").value.split("|");
        return { at, before: b === "1", text: r.querySelector("[data-note]").value };
      }) };
  }

  _page(html) {
    this._mini = null;
    this.shadowRoot.innerHTML = `<style>${EDIT_CSS}</style><div class="ed">${html}</div>`;
    const root = this.shadowRoot.querySelector(".ed");
    root.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (b?.dataset.act && !b.disabled) this[`_do_${b.dataset.act}`](b);
    });
    return root;
  }

  _render(message = "", isError = false) {
    const from = this._monday, to = addDays(from, 6);
    const f = (d) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
    const today = midnight(new Date());
    const when = this._when();
    let days = "";
    for (let i = 0; i < 7 && this._ready; i++) {
      const d = addDays(from, i);
      const meals = this._labels.map((_, s) => `<div class="meal" data-key="${ymd(d)}|${s}">${this._mealHtml(`${ymd(d)}|${s}`, when)}</div>`).join("");
      days += `<div class="day${d < today ? " past" : ""}"><h3>${d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric" })}${+d === +today ? ", today" : ""}</h3>${meals}</div>`;
    }
    const people = [...new Set([...Object.values(this._saved).map((e) => readMeal(e[0]).who), ...Object.values(this._edits).map((m) => m.who)].map((x) => x.trim()).filter(Boolean))];
    const root = this._page(`${this._kinds().map((_, i) => `<datalist id="ideas-${i}"></datalist>`).join("")}<datalist id="people">${people.map((p) => `<option value="${esc(p)}"></option>`).join("")}</datalist>
      <div class="bar"><button data-act="prev" aria-label="Previous week">‹</button><h2>${f(from)} to ${f(to)}</h2><button data-act="next" aria-label="Next week">›</button></div>
      <div class="tools">${this._cfg.ingredients && this._cfg.shopping ? `<button data-act="shop">Shopping</button>` : ""}${this._cfg.stock ? `<button data-act="stock">Stock</button>` : ""}${this._cfg.ingredients ? `<button data-act="dishes">Dishes</button>` : ""}<button data-act="print">Print week</button><button data-act="screen">Screen</button>${this._cfg.log ? `<button data-act="log">Changes</button>` : ""}</div>
      <div class="days">${days}</div>
      <div class="foot"><div class="msg" role="status"></div>
        ${this._ready ? `<button data-act="copy">Copy last week</button>` : `<button data-act="reload">Reload</button>`}
        <button class="main-btn" data-act="save"></button></div>`);
    this._drawIdeas();
    this._stockBadge();
    root.addEventListener("input", (e) => {
      const box = e.target.closest(".meal");
      if (!box || e.target.dataset.f === "out") return;
      this._setEdit(box.dataset.key, this._collect(box));
      this._status();
    });
    root.addEventListener("change", (e) => {
      if (e.target.dataset.f !== "out") return;
      // Eating out clears the food, and unticking brings it back.
      const key = e.target.closest(".meal").dataset.key;
      const m = this._collect(e.target.closest(".meal"));
      if (m.out) { this._stash[key] = { title: m.title, fields: m.fields }; m.title = ""; m.fields = []; } else {
        if (m.title.trim() === this._outTitle(key)) m.title = "";
        if (!m.title && this._stash[key]) Object.assign(m, this._stash[key]);
      }
      this._setEdit(key, m);
      this._redraw(key);
    });
    root.addEventListener("toggle", (e) => {
      const key = e.target.closest?.(".meal")?.dataset.key;
      if (key) this._shown[e.target.open ? "add" : "delete"](key);
    }, true);
    this._status(message, isError);
  }

  _status(message = "", isError = false) {
    if (!this.shadowRoot.querySelector("[data-act=save]")) return;
    this._lastMsg = message; this._lastErr = isError;
    const keys = Object.keys(this._edits);
    const bad = new Set(keys.filter((k) => !this._edits[k].title.trim() && !this._edits[k].out && !blankMeal(this._edits[k])));
    const when = this._when();
    for (const box of this.shadowRoot.querySelectorAll(".meal")) {
      const k = box.dataset.key;
      box.classList.toggle("changed", k in this._edits);
      box.classList.toggle("bad", bad.has(k));
      box.classList.toggle("moving", k === this._moving);
      box.querySelector(".had").textContent = this._lastHad(k, this._current(k), when);
    }
    const save = this.shadowRoot.querySelector("[data-act=save]");
    save.textContent = this._busy ? "Saving…" : keys.length ? `Save ${keys.length} meal${keys.length > 1 ? "s" : ""}` : "Saved";
    save.disabled = this._busy || !keys.length || bad.size > 0 || !!this._moving;
    if (this._moving && !message) message = `Moving ${this._name(this._moving, "short")}. Tap where it should go. You can change week first.`;
    if (bad.size && !message) { message = `${this._name([...bad][0], "short")} needs a main, or clear that meal.`; isError = true; }
    const msg = this.shadowRoot.querySelector(".msg");
    msg.textContent = message;
    msg.classList.toggle("err", isError);
  }

  _go(n) { if (this._busy) return; this._monday = addDays(this._monday, n); this._load(); }
  _do_prev() { this._go(-7); }
  _do_next() { this._go(7); }
  _do_reload() { this._load(); }

  _do_clear(b) {
    const key = b.closest(".meal").dataset.key;
    this._setEdit(key, readMeal());
    this._redraw(key);
  }

  _do_note(b) {
    const key = b.closest(".meal").dataset.key;
    const m = this._collect(b.closest(".meal"));
    m.notes.push({ at: this._visits[0] || "", before: !this._visits.length, text: "" });
    this._shown.add(key);
    this._edits[key] = m;
    this._redraw(key);
    this.shadowRoot.querySelector(`.meal[data-key="${key}"]`).querySelectorAll(".note-row select")[m.notes.length - 1].focus();
  }

  _do_unnote(b) {
    const key = b.closest(".meal").dataset.key;
    const m = this._collect(b.closest(".meal"));
    m.notes.splice(+b.dataset.i, 1);
    this._setEdit(key, m);
    this._redraw(key);
  }

  _do_move(b) { this._moving = b.closest(".meal").dataset.key; this._render(); }
  _do_nomove() { this._moving = null; this._render(); }
  _do_put(b) {
    const from = this._moving, to = b.closest(".meal").dataset.key;
    const a = this._current(from), c = this._current(to);
    const fit = (m, was) => ({ ...m, title: m.out && m.title.trim() === this._outTitle(was) ? "" : m.title });
    const swap = !blankMeal(c);
    this._links = this._links || {};
    this._links[to] = this._links[from] = `${Date.now()}`; // so undo puts both back together
    this._setEdit(to, fit(a, from));
    this._setEdit(from, fit(c, to));
    this._moving = null;
    this._render(`${swap ? "Swapped" : "Moved"}. Notes moved too, so check them, then save.`);
  }

  async _do_copy() {
    // Only fills empty meals, and nothing is saved until Save is tapped.
    const week = this._monday;
    let last;
    try { last = await this._fetch(addDays(week, -7), week); } catch (e) {
      this._status("Couldn't read last week. Try again.", true); return;
    }
    if (week !== this._monday) return;
    let n = 0;
    for (const key of this._keys(week)) {
      const ev = (last[`${ymd(addDays(this._day(key), -7))}|${key.split("|")[1]}`] || [])[0];
      if (ev && blankMeal(this._current(key))) { this._setEdit(key, readMeal(ev)); n++; }
    }
    this._render(n ? `Copied ${n} meal${n > 1 ? "s" : ""}. Check them, then save.` : "Nothing to copy into the empty meals.");
  }

  /* ----- Shopping: ingredients live in a to-do list, one item per dish, one ingredient per line. ----- */
  async _todo(id) {
    const res = await this._hass.callWS({ type: "todo/item/list", entity_id: id });
    return res.items || [];
  }

  async _readBook() {
    this._book = {}; this._choices = {};
    if (!this._cfg.ingredients) return;
    for (const it of await this._todo(this._cfg.ingredients)) this._book[it.summary.trim().toLowerCase()] = it;
    this._readKnown();
    this._choices = {};
    for (const l of (this._book[AISLE_ITEM]?.description || "").split("\n")) {
      const i = l.lastIndexOf(" = ");
      if (i > 0 && AISLES.includes(l.slice(i + 3).trim())) this._choices[l.slice(0, i).trim()] = l.slice(i + 3).trim();
    }
  }
  _aisle(text) { const k = plainItem(text); return this._choices[k] || guessAisle(text); }

  async _do_shop() {
    const week = this._monday;
    try { await this._readBook(); await this._readStock(); } catch (e) { this._status("Couldn't read the ingredients or stock list. Try again.", true); return; }
    if (week !== this._monday) return;
    // Every dish still to come this week. Eating out and food someone is bringing need no shopping.
    const food = new Set(this._fields.flat().map((f) => f.toLowerCase()));
    const dishes = new Map();
    this._brought = [];
    for (const key of this._keys(week)) {
      const [date, s] = key.split("|");
      const m = this._current(key);
      const end = (this._saved[key] || [])[0]?.end.dateTime || this._plusHour(date, this._times[s]);
      if (new Date(end) <= new Date() || m.out || blankMeal(m)) continue;
      if (m.who.trim() && m.how === "Bringing") { this._brought.push(`${this._name(key, "short")} (${m.who.trim()})`); continue; }
      for (const name of [m.title, ...m.fields.filter((f) => food.has(f[0].toLowerCase())).map((f) => f[1])].map((x) => x.trim()).filter(Boolean)) {
        const k = name.toLowerCase();
        if (!dishes.has(k)) dishes.set(k, { key: k, name, when: [] });
        dishes.get(k).when.push(this._name(key, "short"));
      }
    }
    this._dishes = [...dishes.values()];
    this._skip = new Set();
    this._renderShop();
  }

  _lines(key) {
    if (!this._book?.[key]) for (const kind of this._kinds()) { const to = this._proper(kind, key).toLowerCase(); if (this._book?.[to]) { key = to; break; } }
    return (this._book?.[key]?.description || "").split("\n").map((x) => x.trim()).filter(Boolean);
  }

  _basket() {
    const plan = this._cfg.stock ? this._simulate(addDays(this._monday, 7)) : null;
    const out = new Map();
    const needed = new Set();
    for (const d of this._dishes) for (const line of this._lines(d.key)) {
      const n = d.when.length - (plan?.ready.get(d.key) || 0); // ready-made ones need no ingredients
      if (n <= 0) continue;
      const kept = plan && findStock(plan.items, line);
      if (kept) { needed.add(kept); continue; }
      const k = line.toLowerCase();
      const had = out.get(k) || { k, line, n: 0 };
      had.n += n;
      out.set(k, had);
    }
    this._covered = [];
    for (const x of plan?.items || []) {
      const buy = Math.max(x.keep - x.left, !x.auto && needed.has(x) && !x.now ? 1 : 0, 0);
      if (buy && !this._lines(x.name.trim().toLowerCase()).length) out.set(`stock ${x.key} ${x.place}`, { k: `stock ${x.key} ${x.place}`, line: x.name, n: buy, frozen: x.place === "Freezer", why: x.left < 0 ? "Not enough for the plan" : "Running low" });
      else if (needed.has(x)) this._covered.push(`${x.name} (${x.now} in the ${x.place.toLowerCase()})`);
    }
    return byAisle([...out.values()].map((x) => ({ k: x.k, line: x.line, why: x.why, text: x.n > 1 ? `${x.line} ×${x.n}` : x.line, aisle: this._choices[plainItem(x.line)] || (x.frozen ? "Frozen" : guessAisle(x.line)) })));
  }

  _renderShop() {
    const count = (key) => { const n = this._lines(key).length; return n ? `${n} ingredient${n > 1 ? "s" : ""}` : "None saved yet"; };
    const root = this._page(`<div class="shop">
      <div class="bar"><button data-act="back">Back</button><h2>Shopping</h2><button data-act="list">Open list</button></div>
      <h3>Ingredients for each dish</h3>
      <div class="hint">One per line. They're saved for next time.${this._brought.length ? ` Left out because someone is bringing it: ${esc(this._brought.join(", "))}.` : ""}</div>
      ${this._dishes.length ? this._dishes.map((d) => `<details class="dish" data-key="${esc(d.key)}"><summary><b>${esc(d.name)}</b><span class="hint">${count(d.key)}</span></summary>
        <div class="hint">${esc(d.when.join(", "))}</div>
        <textarea rows="5" aria-label="Ingredients for ${esc(d.name)}">${esc(this._lines(d.key).join("\n"))}</textarea></details>`).join("") : `<p>No meals still to come in this week.</p>`}
      <h3>To buy</h3><div class="hint">Untick anything already in the cupboard. If something is in the wrong aisle, change it once and it's remembered.</div><div class="basket"></div>
      <div class="foot"><div class="msg" role="status"></div><button class="main-btn" data-act="buy"></button></div></div>`);
    root.addEventListener("change", (e) => {
      const dish = e.target.closest(".dish");
      if (dish) {
        const text = e.target.value; // read now, the event is emptied once this handler ends
        this._queue(() => this._saveDish(dish.dataset.key, text)).then(() => { dish.querySelector("summary .hint").textContent = count(dish.dataset.key); this._drawBasket(); });
      } else if (e.target.dataset.aisle !== undefined) {
        this._choices[plainItem(e.target.dataset.aisle)] = e.target.value;
        this._drawBasket();
        this._queue(() => this._saveChoices());
      } else if (e.target.dataset.item !== undefined) {
        if (e.target.checked) this._skip.delete(e.target.dataset.item); else this._skip.add(e.target.dataset.item);
        this._drawBuy();
      }
    });
    this._drawBasket();
  }

  _queue(job) { this._saving = (this._saving || Promise.resolve()).then(job); return this._saving; }

  _shopSay(text, err = false) {
    const m = this.shadowRoot.querySelector(".msg");
    if (!m) return;
    m.textContent = text;
    m.classList.toggle("err", err);
  }

  _drawBasket() {
    const box = this.shadowRoot.querySelector(".basket");
    if (!box) return;
    let aisle = "";
    const items = this._basket();
    box.innerHTML = (this._covered.length ? `<p class="hint">Already in stock, so not listed: ${esc(this._covered.join(", "))}.</p>` : "") + (items.map((x) => `${x.aisle !== aisle ? `<h4>${esc(aisle = x.aisle)}</h4>` : ""}<div class="tick"><label><input type="checkbox" data-item="${esc(x.k)}"${this._skip.has(x.k) ? "" : " checked"}><span>${esc(x.text)}${x.why ? `<span class="hint why">${x.why}</span>` : ""}</span></label>
      <select data-aisle="${esc(x.line)}" aria-label="Aisle for ${esc(x.line)}">${AISLES.map((a) => `<option${a === x.aisle ? " selected" : ""}>${a}</option>`).join("")}</select></div>`).join("") || `<p>${this._covered.length ? "Nothing to buy." : "Add ingredients to a dish and they'll appear here."}</p>`);
    this._drawBuy();
  }

  _drawBuy() {
    const b = this.shadowRoot.querySelector("[data-act=buy]");
    if (!b) return;
    const n = this._basket().filter((x) => !this._skip.has(x.k)).length;
    b.textContent = n ? `Add ${n} item${n > 1 ? "s" : ""} to shopping list` : "Nothing to add";
    b.disabled = !n;
  }

  async _saveBook(name, description) {
    const list = this._cfg.ingredients, key = name.trim().toLowerCase(), had = this._book[key];
    if (had) await this._hass.callService("todo", "update_item", { entity_id: list, item: had.uid, description });
    else if (description) await this._hass.callService("todo", "add_item", { entity_id: list, item: name, description });
    const now = (await this._todo(list)).find((i) => i.summary.trim().toLowerCase() === key);
    if (now) this._book[key] = now;
  }

  async _saveDish(key, text) {
    const name = this._dishes.find((d) => d.key === key).name;
    try {
      await this._saveBook(name, text.split("\n").map((x) => x.trim()).filter(Boolean).join("\n"));
      this._shopSay(`Saved ingredients for ${name}.`);
    } catch (e) {
      this._shopSay(`Ingredients for ${name} weren't saved (${e?.message || "connection problem"}). Your text is still in the box.`, true);
    }
  }

  async _saveChoices() {
    try {
      await this._saveBook(AISLE_ITEM, Object.entries(this._choices).map(([k, v]) => `${k} = ${v}`).join("\n"));
      this._shopSay("Aisle remembered.");
    } catch (e) { this._shopSay("The aisle wasn't saved. Try again.", true); }
  }

  async _do_buy(b) {
    b.disabled = true;
    await this._saving;
    const list = this._cfg.shopping;
    let added = 0, already = 0;
    try {
      const open = new Set((await this._todo(list)).filter((i) => i.status !== "completed").map((i) => i.summary.trim().toLowerCase()));
      for (const x of this._basket().filter((i) => !this._skip.has(i.k))) {
        if (open.has(x.text.toLowerCase())) { already++; continue; }
        await this._hass.callService("todo", "add_item", { entity_id: list, item: x.text });
        added++;
      }
      this._shopSay(`Added ${added} item${added === 1 ? "" : "s"}.${already ? ` ${already} already on the list.` : ""}`);
    } catch (e) {
      this._shopSay(`Added ${added}, then it stopped (${e?.message || "connection problem"}). Tap again to add the rest.`, true);
    }
    this._drawBuy();
  }

  async _do_back() { await this._saving; this._render(); }

  // The list as you walk round the shop: grouped by aisle, tick things off.
  async _do_list(b, message = "") {
    await this._saving;
    let items;
    try { items = (await this._todo(this._cfg.shopping)).filter((i) => i.status !== "completed"); await this._readStock(); } catch (e) { this._shopSay("Couldn't read the shopping list. Try again.", true); return; }
    let aisle = "";
    const rows = byAisle(items.map((i) => ({ uid: i.uid || i.summary, text: i.summary, aisle: this._aisle(i.summary) })));
    const root = this._page(`<div class="shop"><div class="bar"><button data-act="shop">Back</button><h2>In the shop</h2><button data-act="list">Refresh</button></div>
      ${rows.map((x) => `${x.aisle !== aisle ? `<h4>${esc(aisle = x.aisle)}</h4>` : ""}<div class="tick"><label><input type="checkbox" data-uid="${esc(x.uid)}">${esc(x.text)}</label></div>`).join("") || "<p>Nothing left to buy.</p>"}
      <div class="msg" role="status"></div></div>`);
    if (message) this._shopSay(message);
    root.addEventListener("change", async (e) => {
      const box = e.target, on = box.checked;
      box.closest(".tick").classList.toggle("got", on);
      try {
        await this._hass.callService("todo", "update_item", { entity_id: this._cfg.shopping, item: box.dataset.uid, status: on ? "completed" : "needs_action" });
        // Bought something you keep in stock? Count it in, or back out if unticked.
        const text = rows.find((x) => x.uid === box.dataset.uid).text;
        const kept = this._cfg.stock && findStock(this._stock, text);
        if (kept) {
          const n = howMany(text);
          await this._queue(() => this._setStock(kept, (now) => ({ have: Math.max(0, now + (on ? n : -n)) })));
          this._shopSay(this._stockOk ? `${on ? `Added ${n} to` : `Took ${n} back out of`} stock: ${kept.name}.` : `Ticked, but the stock count for ${kept.name} didn't save.`, !this._stockOk);
        }
      } catch (err) {
        box.checked = !on; box.closest(".tick").classList.toggle("got", !on);
        this._shopSay("That didn't save. Check your signal and try again.", true);
      }
    });
  }

  /* ----- Stock: one to-do item each, holding a count and when it was counted.
     What's left is worked out from the meals since then, so moving or undoing a meal corrects it. ----- */
  async _readStock() {
    this._stock = [];
    if (!this._cfg.stock) return;
    this._stock = (await this._todo(this._cfg.stock)).map(readStock);
    const now = new Date();
    const oldest = this._stock.reduce((a, x) => (x.counted < a ? x.counted : a), now);
    const from = midnight(new Date(Math.max(oldest, addDays(now, -365)))), to = new Date(Math.max(addDays(midnight(now), 28), addDays(this._monday, 7)));
    this._stockEvents = await this._fetch(from, to);
  }

  _simulate(until) {
    const now = new Date();
    const items = this._stock.map((x) => ({ ...x, now: x.have, left: x.have, short: "" }));
    const food = new Set(this._fields.flat().map((f) => f.toLowerCase()));
    const ready = new Map();
    const meals = [...new Set([...Object.keys(this._stockEvents || {}), ...Object.keys(this._edits)])].map((key) => {
      const [date, s] = key.split("|"), ev = (this._stockEvents?.[key] || [])[0];
      return { key, m: this._edits[key] || readMeal(ev), end: new Date(ev?.end.dateTime || this._plusHour(date, this._times[s])) };
    }).filter((x) => x.end < until && !x.m.out && !(x.m.who.trim() && x.m.how === "Bringing")).sort((a, b) => a.end - b.end);
    for (const { key, m, end } of meals) {
      const past = end <= now;
      const use = (x, n) => {
        if (!x.auto || end <= x.counted) return;
        if (past) x.now = x.left = Math.max(0, x.left - n);
        else { x.left -= n; if (x.left < 0 && !x.short) x.short = key; }
      };
      for (const dish of [m.title, ...m.fields.filter((f) => food.has(f[0].toLowerCase())).map((f) => f[1])].map((d) => d.trim()).filter(Boolean)) {
        const lines = this._lines(dish.toLowerCase());
        const whole = findStock(items, dish);
        // A ready-made one from the freezer beats cooking it from scratch.
        if (whole?.auto && (whole.left > 0 || !lines.length || end <= whole.counted)) {
          use(whole, 1);
          if (!past && key >= ymd(this._monday)) ready.set(dish.toLowerCase(), (ready.get(dish.toLowerCase()) || 0) + 1);
        } else if (lines.length) {
          for (const l of lines) { const x = findStock(items, l); if (x) use(x, howMany(l)); }
        } else {
          const text = ` ${stockKey(dish)} `;
          for (const x of items) if (!x.tin && x.key && text.includes(` ${x.key} `)) use(x, 1);
        }
      }
    }
    return { items, ready };
  }

  _stockWarnings(x) {
    const out = [];
    if (x.short) out.push(`Not enough for ${this._name(x.short, "short")}`);
    else if (x.keep && x.left < x.keep) out.push("Running low");
    if (x.useBy && x.now > 0) {
      const n = Math.round((new Date(`${x.useBy}T00:00:00`) - midnight(new Date())) / DAY);
      if (n < 0) out.push("Past its use-by date"); else if (n <= 2) out.push(n === 0 ? "Use by today" : n === 1 ? "Use by tomorrow" : "Use within 2 days");
    }
    return out;
  }
  _stockEnd() { return addDays(midnight(new Date()), 14); }

  async _stockBadge() {
    if (!this._cfg.stock || !this._ready) return;
    try {
      if (!this._book) await this._readBook();
      await this._readStock();
      const n = this._simulate(this._stockEnd()).items.filter((x) => this._stockWarnings(x).length).length;
      const b = this.shadowRoot.querySelector(".tools [data-act=stock]");
      if (b) b.textContent = n ? `Stock (${n} to check)` : "Stock";
    } catch (e) { /* the Stock page will say if it can't be read */ }
  }

  // change(now) gets the current count, so a tap builds on what's really left.
  async _setStock(item, change) {
    this._stockOk = false;
    try {
      const x = this._stock.find((i) => i.uid === item.uid);
      const now = this._simulate(this._stockEnd()).items.find((i) => i.uid === item.uid).now;
      const next = { ...x, have: now, counted: new Date(), ...change(now) };
      await this._hass.callService("todo", "update_item", { entity_id: this._cfg.stock, item: x.uid, description: writeStock(next) });
      Object.assign(x, next);
      this._stockOk = true;
    } catch (e) { /* caller says so */ }
  }

  async _do_stock() {
    await this._saving;
    try { await this._readBook(); await this._readStock(); } catch (e) { this._status("Couldn't read the stock list. Try again.", true); return; }
    this._openStock = new Set();
    const root = this._page(`<div class="shop"><div class="bar"><button data-act="render">Back</button><h2>Stock</h2><button data-act="stock">Refresh</button></div>
      <form class="addstock"><input name="name" placeholder="Add something, such as Baked beans" aria-label="What to add" maxlength="60" required>
        <div class="pair"><select name="place" aria-label="Where it's kept">${PLACES.map((x) => `<option${x === "Cupboard" ? " selected" : ""}>${x}</option>`).join("")}</select>
        <input name="have" type="number" min="0" max="999" value="1" aria-label="How many"><button class="main-btn">Add</button></div></form>
      <div class="msg" role="status"></div><div class="stock"></div>
      <p class="hint">Planned meals count down by themselves. Tap + or – to correct a count.</p></div>`);
    root.querySelector("form").addEventListener("submit", (e) => { e.preventDefault(); this._addStock(e.target); });
    root.addEventListener("change", (e) => {
      const uid = e.target.closest(".item-row")?.dataset.uid, f = e.target.dataset.set;
      if (!uid || !f) return;
      const v = f === "auto" ? e.target.checked : f === "keep" ? Math.max(0, parseInt(e.target.value, 10) || 0) : e.target.value;
      this._stockEdit(uid, () => ({ [f]: v }));
    });
    root.addEventListener("toggle", (e) => {
      const uid = e.target.closest?.(".item-row")?.dataset.uid;
      if (uid) this._openStock[e.target.open ? "add" : "delete"](uid);
    }, true);
    this._drawStock();
  }

  _drawStock() {
    const box = this.shadowRoot.querySelector(".stock");
    if (!box) return;
    const items = this._simulate(this._stockEnd()).items;
    box.innerHTML = PLACES.map((place) => {
      const list = items.filter((x) => x.place === place).sort((a, b) => a.name.localeCompare(b.name));
      return !list.length ? "" : `<h4>${place}</h4>${list.map((x) => {
        const warn = this._stockWarnings(x), planned = x.now - x.left;
        return `<div class="item-row" data-uid="${esc(x.uid)}"><div class="count"><div><b>${esc(x.name)}</b>
            ${warn.length ? `<div class="warn">${esc(warn.join(". "))}</div>` : ""}${planned > 0 ? `<div class="hint">${planned} planned in the next 2 weeks</div>` : ""}</div>
          <button data-act="less" aria-label="One less ${esc(x.name)}"${x.now ? "" : " disabled"}>–</button><output aria-label="${esc(x.name)} count">${x.now}</output><button data-act="more" aria-label="One more ${esc(x.name)}">+</button></div>
          <details${this._openStock.has(x.uid) ? " open" : ""}><summary>Options</summary>
            <label class="row"><span>Kept in</span><select data-set="place">${PLACES.map((p) => `<option${p === x.place ? " selected" : ""}>${p}</option>`).join("")}</select></label>
            <label class="row"><span>Keep at least</span><input data-set="keep" type="number" min="0" max="99" value="${x.keep}"></label>
            <label class="row"><span>Use by</span><input data-set="useBy" type="date" value="${x.useBy}"></label>
            <label class="check"><input data-set="auto" type="checkbox"${x.auto ? " checked" : ""}>Count down with planned meals</label>
            <button data-act="unstock">Remove from stock</button></details></div>`;
      }).join("")}`;
    }).join("") || "<p>Nothing here yet. Add what's in the freezer, fridge and cupboard.</p>";
  }

  _stockEdit(uid, change) {
    const item = this._stock.find((x) => x.uid === uid);
    return this._queue(() => this._setStock(item, change)).then(() => {
      this._drawStock();
      this._shopSay(this._stockOk ? "" : `${item.name} didn't save. Check your connection and try again.`, !this._stockOk);
    });
  }
  _do_less(b) { b.disabled = true; this._stockEdit(b.closest(".item-row").dataset.uid, (now) => ({ have: Math.max(0, now - 1) })); }
  _do_more(b) { b.disabled = true; this._stockEdit(b.closest(".item-row").dataset.uid, (now) => ({ have: now + 1 })); }

  async _addStock(form) {
    const name = form.elements.name.value.trim(), place = form.elements.place.value, have = Math.max(0, parseInt(form.elements.have.value, 10) || 0);
    if (!name) return;
    const same = this._stock.find((x) => x.key === stockKey(name) && x.place === place);
    if (same) {
      await this._stockEdit(same.uid, (now) => ({ have: now + have }));
      if (this._stockOk) this._shopSay(`${same.name} was already here, so ${have} more ${have === 1 ? "was" : "were"} added.`);
    } else {
      try {
        const x = { place, have, counted: new Date(), keep: 0, useBy: "", auto: true };
        await this._hass.callService("todo", "add_item", { entity_id: this._cfg.stock, item: name, description: writeStock(x) });
        await this._readStock();
        this._drawStock();
        this._shopSay(`Added ${name}.`);
      } catch (e) { this._shopSay(`${name} wasn't added. Try again.`, true); return; }
    }
    form.reset();
    form.elements.name.focus();
  }

  async _do_unstock(b) {
    const uid = b.closest(".item-row").dataset.uid, item = this._stock.find((x) => x.uid === uid);
    if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = `Tap again to remove ${item.name}`; return; }
    try {
      await this._hass.callService("todo", "remove_item", { entity_id: this._cfg.stock, item: uid });
      this._stock = this._stock.filter((x) => x.uid !== uid);
      this._drawStock();
      this._shopSay(`Removed ${item.name}.`);
    } catch (e) { this._shopSay(`${item.name} wasn't removed. Try again.`, true); }
  }

  /* ----- The grandparents' screen: is it on, and what should it be showing? ----- */
  async _findBoard() {
    const look = (x) => {
      if (Array.isArray(x)) { for (const y of x) { const r = look(y); if (r) return r; } return null; }
      if (!x || typeof x !== "object") return null;
      if (x.type === "custom:meal-board") return x;
      return look(Object.values(x).filter((v) => v && typeof v === "object"));
    };
    const boards = await this._hass.callWS({ type: "lovelace/dashboards/list" });
    for (const path of [null, ...boards.map((d) => d.url_path)]) {
      try {
        const found = look((await this._hass.callWS({ type: "lovelace/config", url_path: path })).views);
        if (found) return found;
      } catch (e) { /* that dashboard has no saved layout */ }
    }
    return null;
  }

  async _do_screen() {
    let board = null;
    try { board = await this._findBoard(); } catch (e) { this._status("Couldn't check the screen. Try again.", true); return; }
    const root = this._page(`<div class="shop"><div class="bar"><button data-act="render">Back</button><h2>Their screen</h2><button data-act="screen">Refresh</button></div>
      <div class="state"></div><h3>What it should be showing now</h3><div class="mini"></div></div>`);
    const box = root.querySelector(".state");
    if (!board) { box.textContent = "No dashboard has a Meal Board card yet."; return; }
    const seen = this._hass.states[board.last_seen]?.attributes.timestamp;
    const power = Number(this._hass.states[board.battery]?.state);
    const ago = seen ? Math.max(0, Math.round((Date.now() / 1000 - seen) / 60)) : null;
    const on = ago !== null && ago <= 12;
    const at = seen ? new Date(seen * 1000).toLocaleString("en-GB", { weekday: "long", hour: "numeric", minute: "2-digit", hour12: true }) : "";
    box.innerHTML = board.last_seen
      ? `<p class="light ${on ? "on" : "off"}">${on ? "On" : seen && ago < 1e6 ? "Not checking in" : "Hasn't checked in yet"}</p>
         ${seen && ago < 1e6 ? `<p>Last seen ${on ? (ago < 2 ? "just now" : `${ago} minutes ago`) : esc(at)}.${on ? "" : " It may just be asleep, or its power or internet may be off."}</p>` : ""}
         ${power > 0 ? `<p>Battery ${Math.round(power)}% when last seen.</p>` : ""}`
      : `<p>To see whether it's on, choose a "Last seen" helper in the Meal Board card's settings, under Offline alert.</p>`;
    this._mini = document.createElement("meal-board");
    this._mini.setConfig({ ...board });
    this._mini.preview = true;
    root.querySelector(".mini").append(this._mini);
    this._mini.hass = this._hass;
  }
  _do_render() { this._render(); }

  /* ----- Change log: who changed which meal, kept in a to-do list. ----- */
  _describe(key, a, b) {
    const t = (m) => m.title.trim() || (m.out ? this._outTitle(key) : "");
    const where = this._name(key, "short");
    if (blankMeal(b)) return `${where}: removed ${t(a)}`;
    if (blankMeal(a)) return `${where}: added ${t(b)}`;
    if (t(a) !== t(b)) return `${where}: ${t(a)} changed to ${t(b)}`;
    const parts = [];
    for (const f of new Set([...a.fields, ...b.fields].map((x) => x[0]))) {
      const [x, y] = [this._value(a, f).trim(), this._value(b, f).trim()];
      if (x !== y) parts.push(`${f.toLowerCase()} ${y ? `now ${y}` : "removed"}`);
    }
    if (a.who.trim() !== b.who.trim() || (b.who.trim() && a.how !== b.how)) parts.push(b.who.trim() ? `${b.who.trim()} ${b.how.toLowerCase()}` : `${a.who.trim()} no longer ${a.how.toLowerCase()}`);
    if (JSON.stringify(a.notes) !== JSON.stringify(b.notes)) parts.push(b.notes.length ? `notes now "${b.notes.map((n) => noteLine(n)).join("; ")}"` : "notes removed");
    if (a.out !== b.out) parts.push(b.out ? "not eating at home" : "eating at home");
    return `${where}, ${t(b)}: ${parts.join(", ") || "details changed"}`;
  }

  async _logChanges(lines) {
    if (!this._cfg.log || !lines.length) return true;
    try {
      const who = this._hass.user?.name || "Someone";
      for (const l of lines) await this._hass.callService("todo", "add_item", { entity_id: this._cfg.log, item: l.text, description: `${new Date().toISOString()} ${who}\n${JSON.stringify(l.undo)}` });
      const all = await this._todo(this._cfg.log);
      if (all.length > 300) await this._hass.callService("todo", "remove_item", { entity_id: this._cfg.log, item: all.map((i) => [i.description || "", i.uid]).sort().slice(0, all.length - 250).map((x) => x[1]) });
      return true;
    } catch (e) { return false; }
  }

  async _do_log() {
    let items;
    try { items = await this._todo(this._cfg.log); } catch (e) { this._status("Couldn't read the change log. Try again.", true); return; }
    const rows = items.map((i) => {
      const [head, extra] = (i.description || "").split("\n");
      const [, when, who] = /^(\S+) (.*)$/.exec(head) || [];
      let undo = null;
      try { undo = JSON.parse(extra); } catch (e) { /* made before undo existed */ }
      return { when: new Date(when), who, text: i.summary, undo };
    })
      .filter((x) => !isNaN(x.when)).sort((a, b) => b.when - a.when).slice(0, 100);
    this._log = rows;
    this._page(`<div class="shop"><div class="bar"><button data-act="render">Back</button><h2>Changes</h2></div><div class="msg" role="status"></div>
      ${rows.map((x, i) => `<div class="change">${x.undo ? `<button data-act="undo" data-i="${i}" aria-label="Undo ${esc(x.text)}">${x.undo.g ? "Undo move" : "Undo"}</button>` : ""}<b>${esc(x.text)}</b><div class="hint">${esc(x.who)}, ${x.when.toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true })}</div></div>`).join("") || "<p>No changes yet.</p>"}
      <p class="hint">Only changes saved from this page are listed, not ones made straight in the Calendar.</p></div>`);
  }

  /* Print: opens a plain one-page week. */
  // Puts a meal back as it was, but only if nobody has changed it since.
  async _do_undo(b) {
    const pick = this._log[+b.dataset.i];
    const group = pick.undo.g ? this._log.filter((x) => x.undo?.g === pick.undo.g) : [pick];
    const say = (t, err) => { this._shopSay(t, err); this.shadowRoot.querySelector(".msg").scrollIntoView({ block: "center" }); };
    b.disabled = true;
    const done = [], mine = [];
    try {
      for (const { undo } of group) {
        if (this._edits[undo.k]) { say(`You have unsaved changes to ${this._name(undo.k, "short")}. Save or clear those first.`, true); return; }
        const day = this._day(undo.k), found = (await this._fetch(day, addDays(day, 1)))[undo.k];
        if (this._norm(undo.k, readMeal(found?.[0])) !== this._norm(undo.k, unpackMeal(undo.a))) {
          say(`${this._name(undo.k, "short")} has been changed again since. Undo the newer change first.`, true); return;
        }
        if (found) this._saved[undo.k] = found; else delete this._saved[undo.k];
      }
      const g = group.length > 1 ? `${Date.now()}` : undefined;
      for (const { undo } of group) {
        const k = undo.k, was = this._original(k), back = unpackMeal(undo.b);
        const entry = { text: `Undone. ${this._describe(k, was, back)}`, undo: { k, b: packMeal(was, this._saved[k]?.[0]), a: undo.b, g } };
        this._edits[k] = back; mine.push(k);
        await this._saveOne(k);
        delete this._edits[k]; delete this._saved[k];
        this._history[k] = this._glance(back);
        if (blankMeal(back)) delete this._history[k];
        done.push(entry);
      }
      await this._logChanges(done);
      await this._load("Undone.");
      if (this._ready) { await this._do_log(); say(`Undone: ${group.map((x) => this._name(x.undo.k, "short")).join(" and ")}.`); }
    } catch (e) {
      for (const k of mine) delete this._edits[k];
      await this._logChanges(done);
      say(`${done.length ? "Only part of that was undone" : "That wasn't undone"} (${e?.message || "connection problem"}). Check the week before trying again.`, true);
    } finally { b.disabled = false; }
  }

  async _do_print() {
    if (/Home ?Assistant\//i.test(navigator.userAgent)) {
      this._status("The Home Assistant app can't print. Open this page in Chrome or Safari and tap Print week there.", true);
      return;
    }
    const tab = window.open("", "_blank");
    if (!tab) { this._status("Your browser blocked the print page. Allow pop-ups for this site and try again.", true); return; }
    tab.document.write("<p style='font-family:sans-serif'>Getting the week ready…</p>");
    const from = this._monday, to = addDays(from, 7);
    const people = (this._cfg.calendars || []).map((c) => (typeof c === "string" ? { entity: c } : c)).filter((c) => c?.entity);
    let missing = false;
    const lists = await Promise.all(people.map(async (c) => {
      try { return (await this._hass.callApi("GET", `calendars/${c.entity}${range(from, to)}`)).map((e) => ({ ...e, who: c.name })); } catch (e) { missing = true; return []; }
    }));
    const events = lists.flat().map((e) => {
      const at = (v) => (v.dateTime ? new Date(v.dateTime) : new Date(`${v.date}T00:00:00`));
      return { title: e.summary, who: e.who, allDay: !e.start.dateTime, start: at(e.start), end: at(e.end) };
    });
    const clock = (d) => d.toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true });
    let rows = "";
    for (let i = 0; i < 7; i++) {
      const d = addDays(from, i), next = addDays(d, 1);
      const cells = this._labels.map((_, s) => {
        const key = `${ymd(d)}|${s}`, m = this._current(key);
        if (blankMeal(m)) return "<td></td>";
        const lines = [...m.fields.filter((f) => f[1].trim()).map((f) => `${f[0]}: ${f[1].trim()}`), whoLine(m), ...m.notes.filter((n) => n.text.trim()).map(noteLine), ...m.other].filter(Boolean);
        return `<td><b>${esc(m.title.trim() || this._outTitle(key))}</b>${lines.map((l) => `<div>${esc(l)}</div>`).join("")}</td>`;
      }).join("");
      const day = events.filter((e) => e.start < next && (e.end > d || e.start >= d)).sort((a, b) => b.allDay - a.allDay || a.start - b.start)
        .map((e) => `<div>${!e.allDay && e.start >= d ? `${clock(e.start)} ` : ""}${e.who ? `${esc(e.who)}: ` : ""}${esc(e.title)}</div>`).join("");
      rows += `<tr><th>${d.toLocaleDateString("en-GB", { weekday: "long" })}<span>${d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span></th>${cells}${people.length ? `<td>${day}</td>` : ""}</tr>`;
    }
    const f = (d) => d.toLocaleDateString("en-GB", { day: "numeric", month: "long" });
    const title = `Meals, ${f(from)} to ${f(addDays(from, 6))}`;
    tab.document.open();
    tab.document.write(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title><style>
      @page { size:A4 portrait; margin:10mm; }
      body { margin:0; font-family:Arial,Helvetica,sans-serif; color:#000; background:#fff; }
      .page { width:190mm; height:274mm; overflow:hidden; font-size:18pt; }
      h1 { font-size:1.35em; margin:0 0 .4em; }
      table { width:189mm; border-collapse:collapse; table-layout:fixed; }
      th, td { border:1px solid #000; padding:.35em .45em; text-align:left; vertical-align:top; overflow-wrap:anywhere; line-height:1.2; }
      td div { font-size:.8em; margin-top:.15em; }
      tbody tr { height:5.3em; }
      thead th { background:#eee; font-size:.8em; }
      th:first-child { width:7em; } thead th:first-child { width:8.75em; } th span { display:block; font-weight:400; font-size:.8em; }
      button { font-size:18px; padding:12px 20px; margin:12px; } @media print { button { display:none; } }
      </style></head><body><button onclick="print()">Print</button><div class="page"><div class="fit"><h1>${title}</h1>${missing ? "<p>Some appointments couldn't be loaded.</p>" : ""}
      <table><thead><tr><th>Day</th>${this._labels.map((l) => `<th>${esc(l)}</th>`).join("")}${people.length ? "<th>Appointments</th>" : ""}</tr></thead><tbody>${rows}</tbody></table></div></div></body></html>`);
    tab.document.close();
    const page = tab.document.querySelector(".page"), fit = tab.document.querySelector(".fit");
    for (let size = 18; fit.offsetHeight > page.clientHeight && size > 7; size -= 0.5) page.style.fontSize = `${size}pt`;
    tab.focus();
    setTimeout(() => tab.print(), 300);
  }

  async _saveOne(key) {
    const [date, s] = key.split("|");
    const slot = +s, ev = (this._saved[key] || [])[0], m = this._edits[key];
    const id = this._cfg.meals;
    const ref = ev && { uid: ev.uid, ...(ev.recurrence_id ? { recurrence_id: ev.recurrence_id } : {}) };
    const remove = () => this._hass.callWS({ type: "calendar/event/delete", entity_id: id, ...ref });
    if (ev && !ev.uid) throw new Error("this calendar can't be edited from Home Assistant");
    if (blankMeal(m)) { if (ev) await remove(); return; }

    const time = this._times[slot];
    const event = {
      summary: m.title.trim() || this._outTitle(key),
      description: writeMeal(m),
      dtstart: ev ? ev.start.dateTime || ev.start.date : m.start || `${date}T${time}:00`,
      dtend: ev ? ev.end.dateTime || ev.end.date : m.end || this._plusHour(date, time),
    };
    if (ev?.location) event.location = ev.location;
    const canUpdate = (this._hass.states[id]?.attributes.supported_features || 0) & 4;
    if (ev && canUpdate) {
      await this._hass.callWS({ type: "calendar/event/update", entity_id: id, ...ref, event });
    } else {
      // Google and some others can only add and delete, so add the new one before removing the old.
      await this._hass.callWS({ type: "calendar/event/create", entity_id: id, event });
      if (ev) await remove();
    }
  }

  _plusHour(date, time) {
    const d = new Date(`${date}T${time}:00`);
    d.setHours(d.getHours() + 1);
    return `${ymd(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:00`;
  }

  async _do_save() {
    this._busy = true;
    this.shadowRoot.querySelectorAll("input, button, select").forEach((x) => { x.disabled = true; });
    this._status();
    let failed = 0, why = "";
    const done = [];
    for (const key of Object.keys(this._edits)) {
      const was = this._original(key);
      const line = { text: this._describe(key, was, this._edits[key]), undo: { k: key, b: packMeal(was, (this._saved[key] || [])[0]), a: packMeal(this._edits[key]), g: this._links?.[key] } };
      try {
        await this._saveOne(key);
        const m = this._edits[key];
        this._history[key] = this._glance(m);
        if (blankMeal(m)) delete this._history[key];
        delete this._edits[key]; delete this._saved[key]; delete this._links?.[key]; done.push(line);
      } catch (e) { failed++; why = e?.message || "connection problem"; }
    }
    const logged = await this._logChanges(done);
    if (this._cfg.ingredients && done.length) { try { await this._changeKnown(); } catch (e) { /* picked up next time */ } }
    this._busy = false;
    if (failed) {
      await this._load();
      if (this._ready) this._status(`${failed} not saved (${why}). They're still here, so try again.`, true);
    } else {
      await this._load(`Saved ${done.length} meal${done.length > 1 ? "s" : ""}.${logged ? "" : " The change log couldn't be updated."}`);
    }
  }
}

/* Family Message: send a note to the meal board from your phone.
 *
 * type: custom:family-message
 * messages: calendar.messages           (a separate Local calendar, also set on the board)
 */
const MSG_CSS = `${EDIT_CSS}
.box { background:#fff; border-radius:10px; padding:16px; max-width:560px; margin:0 auto 12px; }
.box h2 { font-size:20px; font-weight:500; margin:0 0 12px; color:#1f5c4a; }
.box label { display:block; font-size:14px; color:#4d5c56; margin-bottom:10px; }
.box input, .box textarea, .box select { display:block; width:100%; font:inherit; font-size:16px; color:#1d2a26; background:#fff; border:1px solid #87958f; border-radius:8px; padding:10px; margin:4px 0 0; height:auto; min-height:44px; }
textarea { resize:vertical; }
textarea:focus-visible, select:focus-visible { outline:3px solid #a03c12; outline-offset:1px; }
.box .main-btn { width:100%; }
.box .msg { margin-top:10px; }
.item { display:flex; align-items:center; gap:12px; padding:10px 0; border-top:1px solid #d9d5ca; }
.item div { flex:1; min-width:0; overflow-wrap:anywhere; }
[hidden] { display:none !important; }`;

class FamilyMessage extends HTMLElement {
  setConfig(config) {
    if (!config.messages) throw new Error("Set 'messages' to your messages calendar, e.g. calendar.messages");
    this._cfg = config;
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    this._draw();
    if (this._hass) this._list();
  }

  set hass(hass) {
    const old = this._hass;
    this._hass = hass;
    const id = this._cfg?.messages;
    if (id && (!old || old.states?.[id] !== hass.states?.[id])) this._list();
  }

  getCardSize() { return 6; }

  static getConfigElement() { return document.createElement("family-message-settings"); }
  static getStubConfig(hass) { return { messages: guess(hass, "message") || "calendar.messages" }; }

  _at(days, hour) { const d = addDays(new Date(), days); d.setHours(hour); return d; }

  _draw() {
    const tonight = this._at(0, 21) - Date.now() > 3600000;
    this.shadowRoot.innerHTML = `<style>${MSG_CSS}</style><div class="ed"><div class="box">
      <h2>Send a message to the screen</h2>
      <label>Message<textarea rows="3" maxlength="140"></textarea></label>
      <label>Show until<select>
        ${tonight ? `<option value="0">9 pm today</option>` : ""}
        <option value="1">9 pm tomorrow</option><option value="7">9 pm in a week</option><option value="pick">Pick a time</option>
      </select></label>
      <label class="pick" hidden>Date and time<input type="datetime-local"></label>
      <button class="main-btn">Send</button><div class="msg" role="status"></div></div>
      <div class="box list" hidden></div></div>`;
    const $ = (q) => this.shadowRoot.querySelector(q);
    $("select").addEventListener("change", (e) => { $(".pick").hidden = e.target.value !== "pick"; });
    $(".main-btn").addEventListener("click", () => this._send());
    $(".list").addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (b) this._remove(b);
    });
  }

  _say(text, err = false) {
    const m = this.shadowRoot.querySelector(".msg");
    m.textContent = text;
    m.classList.toggle("err", err);
  }

  async _send() {
    const $ = (q) => this.shadowRoot.querySelector(q);
    const text = $("textarea").value.trim().replace(/\s+/g, " ");
    const choice = $("select").value;
    const until = choice === "pick" ? new Date($(".pick input").value) : this._at(+choice, 21);
    if (!text) { this._say("Type a message first.", true); return; }
    if (!(until > new Date())) { this._say("Pick a time that's still to come.", true); return; }
    const btn = $(".main-btn");
    btn.disabled = true;
    try {
      await this._hass.callWS({
        type: "calendar/event/create", entity_id: this._cfg.messages,
        event: { summary: text, dtstart: new Date(Date.now() - 60000).toISOString(), dtend: until.toISOString() },
      });
      $("textarea").value = "";
      this._say("Sent.");
      this._list();
    } catch (e) {
      this._say(`Not sent (${e?.message || "connection problem"}). Your message is still here.`, true);
    }
    btn.disabled = false;
  }

  async _list() {
    const now = new Date();
    let evs;
    try { evs = await this._hass.callApi("GET", `calendars/${this._cfg.messages}${range(now, addDays(now, 60))}`); } catch (e) { return; }
    const live = evs.filter((e) => new Date(e.end.dateTime || `${e.end.date}T00:00:00`) > now);
    const box = this.shadowRoot.querySelector(".list");
    box.hidden = !live.length;
    box.innerHTML = `<h2>On the screen</h2>${live.map((e) => {
      const end = new Date(e.end.dateTime || `${e.end.date}T00:00:00`);
      return `<div class="item"><div>${esc(e.summary)}<div class="hint">Until ${end.toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true })}</div></div><button data-uid="${esc(e.uid)}" data-rid="${esc(e.recurrence_id)}">Remove</button></div>`;
    }).join("")}`;
  }

  async _remove(b) {
    b.disabled = true;
    const { uid, rid } = b.dataset;
    try {
      await this._hass.callWS({ type: "calendar/event/delete", entity_id: this._cfg.messages, uid, ...(rid ? { recurrence_id: rid } : {}) });
      this._say("Removed.");
    } catch (e) {
      this._say(`Not removed (${e?.message || "connection problem"}).`, true);
    }
    this._list();
  }
}

/* ---------- Settings forms, shown when you edit a card ---------- */
const calendarPick = { entity: { filter: { domain: "calendar" } } };
const colour = (name) => ({ name, selector: { color_rgb: {} } });
const peopleField = (withColour) => ({ name: "calendars", selector: { object: { multiple: true, label_field: "name", description_field: "entity", fields: {
  entity: { label: "Calendar", required: true, selector: calendarPick },
  name: { label: "Person's name (optional)", selector: { text: {} } },
  ...(withColour ? { color: { label: "Colour", selector: { color_rgb: {} } } } : {}),
} } } });
const LABELS = {
  meals: "Meals calendar", messages: "Family messages calendar (optional)", labels: "Meal names",
  calendars: "Appointment calendars", theme: "Theme", font: "Font", text_size: "Size of today's text",
  week_size: "Size of this week's text", background: "Background", text_color: "Text", heading_color: "Day and headings",
  highlight_color: "Next meal and times", week_background: "This week background", week_text_color: "This week text",
  message_background: "Family message background", show_clock: "Show the time", clock_24h: "24-hour clock",
  night_mode: "Night mode", night_from: "Night starts", night_to: "Night ends",
  last_seen: "Last seen helper (date and time)", battery: "Battery helper (number, optional)", tablet_user: "Tablet's login name (optional)",
  stock: "Stock list (a Local to-do list)", visits: "Carer visit times", log: "Change log (a Local to-do list)", show_carers: "Show carer notes",
  ingredients: "Ingredients list (a Local to-do list)", shopping: "Shopping list",
  show_week: "Show this week", hide_header: "Home Assistant's top bar is hidden",
};
const HELP = {
  labels: "Two or three, in order. For example Lunch and Tea.",
  calendars: "Add a name to show a coloured label for that person.",
  theme: "Picking a theme resets the colours below.",
  night_mode: "Switches to the Dark theme between these times.",
  last_seen: "The tablet updates this every 5 minutes while the screen is running.",
  tablet_user: "Leave empty to count any login that isn't an administrator.",
  visits: "For example 3pm and 7pm. Leave empty if there are no carers.",
  log: "Remembers who changed which meal, so you can undo it.",
  stock: "Counts what's in the freezer, fridge and cupboard.",
  ingredients: "Remembers the ingredients for each dish.",
  text_size: "If a busy day doesn't fit, the text shrinks until it does.",
};

class SettingsForm extends HTMLElement {
  setConfig(config) { this._cfg = config; this._draw(); }
  set hass(hass) { this._hass = hass; if (this._form) this._form.hass = hass; else this._draw(); }

  async _draw() {
    if (!this._cfg || !this._hass) return;
    if (!this._form) {
      if (this._loading) return;
      this._loading = true;
      if (!customElements.get("ha-form")) {
        // Opening a built-in card's editor makes Home Assistant load its form parts.
        const helpers = await window.loadCardHelpers?.();
        const card = await helpers?.createCardElement({ type: "entities", entities: [] });
        await card?.constructor.getConfigElement?.();
        await customElements.whenDefined("ha-form");
      }
      this._form = document.createElement("ha-form");
      this._form.computeLabel = (f) => LABELS[f.name] || f.title || f.name;
      this._form.computeHelper = (f) => this._help?.(f) || HELP[f.name] || "";
      this._form.addEventListener("value-changed", (e) => {
        e.stopPropagation();
        this._cfg = this._save(e.detail.value);
        this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: this._cfg }, bubbles: true, composed: true }));
        this._draw();
      });
      this.append(this._form);
    }
    this._form.hass = this._hass;
    this._form.schema = this._schema();
    this._form.data = this._show(this._cfg);
  }

  _show(cfg) { return cfg; }
  _save(value) { return value; }
}

class MealBoardSettings extends SettingsForm {
  _schema() {
    const pick = (options) => ({ select: { mode: "dropdown", options: options.map(([value, label]) => ({ value, label })) } });
    const size = { number: { min: 60, max: 160, step: 5, mode: "slider", unit_of_measurement: "%" } };
    return this._cached || (this._cached = [
      { name: "meals", required: true, selector: calendarPick },
      { name: "messages", selector: calendarPick },
      peopleField(true),
      { name: "labels", selector: { text: { multiple: true } } },
      { name: "look", type: "expandable", flatten: true, title: "Theme, font and size", icon: "mdi:format-size", expanded: true, schema: [
        { name: "theme", selector: pick([["garden", "Garden (cream and green)"], ["blue", "Blue"], ["dark", "Dark"], ["contrast", "High contrast"]]) },
        { name: "font", selector: pick([["standard", "Standard"], ["easy", "Easy read (clearer letters)"], ["serif", "Traditional"], ["handwritten", "Handwritten"]]) },
        { name: "text_size", selector: size }, { name: "week_size", selector: size },
        { name: "night_mode", selector: { boolean: {} } },
        { name: "", type: "grid", schema: [{ name: "night_from", selector: { time: { no_second: true } } }, { name: "night_to", selector: { time: { no_second: true } } }] },
      ] },
      { name: "colours", type: "expandable", flatten: true, title: "Colours", icon: "mdi:palette", schema: [
        { name: "", type: "grid", schema: Object.keys(THEMES.garden).map(colour) },
      ] },
      { name: "parts", type: "expandable", flatten: true, title: "What to show", icon: "mdi:eye", schema:
        ["show_clock", "clock_24h", "show_week", "show_carers", "hide_header"].map((name) => ({ name, selector: { boolean: {} } })) },
      { name: "checkin", type: "expandable", flatten: true, title: "Offline alert", icon: "mdi:tablet", schema: [
        { name: "last_seen", selector: { entity: { filter: { domain: "input_datetime" } } } },
        { name: "battery", selector: { entity: { filter: { domain: "input_number" } } } },
        { name: "tablet_user", selector: { text: {} } },
      ] },
    ]);
  }

  // Fill in the defaults so the form shows what's really on screen.
  _show(cfg) {
    const t = themeOf(cfg);
    let n = 0;
    return {
      ...LOOK, ...cfg, labels: cfg.labels || mealNames(cfg),
      ...Object.fromEntries(Object.keys(t).map((k) => [k, toRgb(toHex(cfg[k], t[k]))])),
      calendars: (cfg.calendars || []).map((c) => (typeof c === "string" ? { entity: c } : c)).map((c) => {
        if (!c.name) return c;
        const own = PEOPLE[n++ % PEOPLE.length];
        return { ...c, color: toRgb(toHex(c.color, own)) };
      }),
    };
  }

  // Save only what differs from the defaults, so the card's settings stay short.
  _save(value) {
    const out = { ...value };
    const changedTheme = value.theme !== (this._cfg.theme || LOOK.theme);
    const t = themeOf(value);
    for (const k of Object.keys(t)) {
      const hex = toHex(value[k], t[k]);
      if (changedTheme || hex === t[k]) delete out[k]; else out[k] = hex;
    }
    for (const [k, v] of Object.entries(LOOK)) if (out[k] === v || out[k] === undefined || out[k] === "") delete out[k];
    let n = 0;
    out.calendars = (value.calendars || []).map((c) => {
      const { color, ...rest } = c;
      if (!rest.name) return color ? { ...rest, color: toHex(color, PEOPLE[0]) } : rest;
      const own = PEOPLE[n++ % PEOPLE.length];
      const hex = toHex(color, own);
      return hex === own ? rest : { ...rest, color: hex };
    });
    if (!out.calendars.length) delete out.calendars;
    for (const k of ["messages", "last_seen", "battery", "tablet_user"]) if (!out[k]) delete out[k];
    return out;
  }
}

class MealEditorSettings extends SettingsForm {
  _schema() {
    return this._cached || (this._cached = [
      { name: "meals", required: true, selector: calendarPick }, { name: "labels", selector: { text: { multiple: true } } },
      { name: "ingredients", selector: { entity: { filter: { domain: "todo" } } } },
      { name: "shopping", selector: { entity: { filter: { domain: "todo" } } } },
      { name: "stock", selector: { entity: { filter: { domain: "todo" } } } },
      { name: "log", selector: { entity: { filter: { domain: "todo" } } } },
      { name: "visits", selector: { text: { multiple: true } } },
      { ...peopleField(false), title: "Appointment calendars" }]);
  }
  _help(f) { return f.name === "calendars" ? "Optional. Only used on the printed week." : ""; }
  _show(cfg) {
    return { ...cfg, labels: cfg.labels || mealNames(cfg), visits: cfg.visits || ["3pm", "7pm"], calendars: (cfg.calendars || []).map((c) => (typeof c === "string" ? { entity: c } : c)) };
  }
  _save(value) {
    const out = { ...value };
    for (const k of ["ingredients", "shopping", "log", "stock"]) if (!out[k]) delete out[k];
    if (!out.calendars?.length) delete out.calendars;
    return out;
  }
}

class FamilyMessageSettings extends SettingsForm {
  _schema() { return this._cached || (this._cached = [{ name: "messages", required: true, selector: calendarPick }]); }
}

for (const [tag, cls] of [["meal-board-settings", MealBoardSettings], ["meal-editor-settings", MealEditorSettings], ["family-message-settings", FamilyMessageSettings]]) {
  if (!customElements.get(tag)) customElements.define(tag, cls);
}

if (!customElements.get("family-message")) customElements.define("family-message", FamilyMessage);
if (!customElements.get("meal-editor")) customElements.define("meal-editor", MealEditor);
if (!customElements.get("meal-board")) customElements.define("meal-board", MealBoard);
window.customCards = window.customCards || [];
window.customCards.push({ type: "meal-board", name: "Meal Board", description: "Today's meals in big, the week in small, plus appointments" });
window.customCards.push({ type: "meal-editor", name: "Meal Editor", description: "Plan a week of meals on one page" });
window.customCards.push({ type: "family-message", name: "Family Message", description: "Send a note to the meal board" });

/* "Easy read" font: Atkinson Hyperlegible, Copyright 2020 Braille Institute of America, Inc.
 * SIL Open Font License 1.1, see OFL.txt. Included here so it works without the internet. */
if (document.fonts && window.FontFace) {
  for (const [weight, data] of [["400", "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"], ["700", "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"]]) {
    document.fonts.add(new FontFace("Meal Board Easy Read", `url(data:font/woff2;base64,${data})`, { weight }));
  }
}
