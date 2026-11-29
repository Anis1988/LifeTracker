import type { Category, Cycle, Item } from './model.ts';
import { addCycle, daysBetween } from './money.ts';

/**
 * 🔁 Finding bills in bank transactions, with free rules (no AI): the same company charging a similar amount at a
 * steady rhythm (every week, month, quarter, year…) is a recurring payment.
 */
export interface Tx { id?: string; posted: string; amount: number; description: string; merchant?: string | null }

const NOISE = /\b(pos|ach|debit|credit|purchase|payment|pmt|recurring|autopay|auto pay|online|web|www|com|inc|llc|ltd|co|corp|card|visa|mastercard|checkcard|chk|ppd|id|ref|des|indn|sq|tst|pp|paypal|ext|withdrawal|bill pay|billpay|transfer to)\b/g;
/** "NETFLIX.COM 866-579-7172 CA" -> "netflix"; "SQ *BLUE BOTTLE 1234" -> "blue bottle". */
export function merchantKey(description: string): string {
  const s = description.toLowerCase()
    .replace(/https?:\/\/\S+/g, ' ')
    // A reference code after the "*" that changes with every charge ("AMAZON PRIME*2K4LM8XY2"): not part of the name.
    .replace(/\*\s*(?=[a-z0-9]*\d[a-z0-9]*\d)[a-z0-9]{6,}\b/g, ' ')
    .replace(/[*#]/g, ' ')
    .replace(/\.(com|net|org|co|io|tv)\b/g, ' ')
    .replace(/\d[\d\-/ ]{3,}/g, ' ') // phone numbers, dates, card digits, store numbers
    .replace(/\b[a-z]{2}\s*$/g, ' ') // trailing state code
    .replace(NOISE, ' ')
    .replace(/[^a-z ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return s.split(' ').filter((w) => w.length > 1).slice(0, 3).join(' ') || description.toLowerCase().trim().slice(0, 30);
}

const RHYTHMS: { cycle: Cycle; days: number; slack: number }[] = [
  { cycle: 'weekly', days: 7, slack: 2 },
  { cycle: 'biweekly', days: 14, slack: 3 },
  { cycle: 'monthly', days: 30.4, slack: 5 },
  { cycle: 'quarterly', days: 91, slack: 10 },
  { cycle: 'semiannual', days: 182, slack: 15 },
  { cycle: 'yearly', days: 365, slack: 20 },
];

export interface Recurring {
  key: string; name: string; cycle: Cycle; amount: number; lastDate: string; nextDue: string; count: number;
  charges: { date: string; amount: number }[]; category: Category; priceChange?: { from: number; to: number; date: string };
}

const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };

/** Known names → category (free guess; you can change it). */
const KNOWN: [RegExp, Category][] = [
  [/netflix|spotify|hulu|disney|hbo|max\b|youtube|apple|icloud|google (one|storage)|amazon prime|prime video|paramount|peacock|audible|kindle|dropbox|adobe|microsoft|office|chatgpt|openai|claude|anthropic|patreon|nyt|new york times|wsj|substack|duolingo|playstation|xbox|nintendo|steam|crunchyroll|siriusxm/, 'subscription'],
  [/mortgage|home loan|rocket|mr cooper|wells fargo home|chase home|loancare|newrez|freedom mortgage/, 'mortgage'],
  [/geico|state farm|progressive|allstate|liberty mutual|usaa|farmers|nationwide|insurance|lemonade|metlife|aflac|travelers/, 'insurance'],
  [/electric|energy|power|gas co|water|sewer|utility|duke|pg e|con ed|edison|national grid|xcel|dominion|trash|waste/, 'utility'],
  [/verizon|t mobile|tmobile|at t|att|mint mobile|visible|cricket|google fi|boost/, 'phone'],
  [/comcast|xfinity|spectrum|cox|frontier|fios|centurylink|starlink|optimum|internet/, 'internet'],
  [/gym|fitness|planet|equinox|peloton|ymca|costco|sam s club|membership|aaa/, 'membership'],
  [/loan|sallie|navient|nelnet|sofi|lending|toyota financial|honda financial|ally|auto finance/, 'loan'],
  [/rent|apartment|property|leasing/, 'rent'],
];
export function guessCategory(name: string): Category {
  const n = name.toLowerCase();
  return KNOWN.find(([re]) => re.test(n))?.[1] ?? 'other';
}
const titleCase = (s: string) => s.replace(/\b[a-z]/g, (c) => c.toUpperCase());

const near = (a: number, ref: number) => Math.abs(a - ref) <= Math.max(1, ref * 0.25);
/** The steady rhythm of these charges (most gaps fit it), or none. */
function rhythmOf(list: Tx[]): (typeof RHYTHMS)[number] | undefined {
  const gaps = list.slice(1).map((t, i) => daysBetween(list[i].posted, t.posted)).filter((g) => g > 0);
  if (!gaps.length) return undefined;
  const gap = median(gaps);
  const rhythm = RHYTHMS.find((r) => Math.abs(gap - r.days) <= r.slack);
  if (!rhythm) return undefined;
  // Most gaps must fit the rhythm (a coffee shop visited "about monthly" by chance doesn't count).
  const fits = gaps.filter((g) => Math.abs(g - rhythm.days) <= rhythm.slack * 1.5).length;
  return fits / gaps.length < 0.7 ? undefined : rhythm;
}
const plainWords = (d: string) => d.toLowerCase().replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim();

/** Groups money-out transactions by company and keeps the ones that repeat at a steady rhythm. */
export function findRecurring(txs: Tx[], minCharges = 2): Recurring[] {
  const groups = new Map<string, Tx[]>();
  for (const t of txs) {
    if (!(t.amount < 0)) continue; // only money going out
    const k = t.merchant || merchantKey(t.description);
    if (!k) continue;
    groups.set(k, [...(groups.get(k) ?? []), t]);
  }
  const out: Recurring[] = [];
  for (const [key, list] of groups) {
    // The same charge seen twice (its bank alert email and the bank line, or a CSV import): counted once.
    const sorted: Tx[] = [];
    for (const t of [...list].sort((a, b) => a.posted.localeCompare(b.posted))) {
      if (!sorted.some((p) => Math.abs(p.amount - t.amount) < 0.01 && daysBetween(p.posted, t.posted) <= 3)) sorted.push(t);
    }
    // The same amount band: most charges within 25% of the typical one (a price change is fine).
    const amounts = sorted.map((t) => -t.amount);
    const typical = median(amounts);
    let steady = sorted.filter((t) => near(-t.amount, typical));
    let rhythm = steady.length >= minCharges ? rhythmOf(steady) : undefined;
    // 💲 A bigger price change (more than a quarter, up or down): the latest charges sit at the new price, right
    // after the old ones and on the same rhythm. Without this the bill kept its old price and then vanished.
    const lastAmount = amounts[amounts.length - 1];
    if (!rhythm || !near(lastAmount, typical)) {
      let i = sorted.length - 1;
      while (i > 0 && near(amounts[i - 1], lastAmount)) i--;
      const before = sorted.slice(0, i);
      const oldRef = before.length ? median(before.map((t) => -t.amount)) : 0;
      const old = before.filter((t) => near(-t.amount, oldRef));
      const was = old.length >= Math.max(2, minCharges) ? rhythmOf(old) : undefined;
      const joined = [...old, ...sorted.slice(i)];
      const step = was ? daysBetween(old[old.length - 1].posted, sorted[i].posted) : 0;
      if (was && Math.abs(step - was.days) <= was.slack * 1.5 && rhythmOf(joined) === was) { steady = joined; rhythm = was; }
    }
    if (!rhythm) continue;
    const last = steady[steady.length - 1];
    // Stopped: no charge for more than 2 rhythms → probably cancelled.
    if (daysBetween(last.posted, new Date().toISOString().slice(0, 10)) > rhythm.days * 2 + rhythm.slack) continue;
    const amount = -last.amount;
    const prev = steady.length >= 2 ? -steady[steady.length - 2].amount : amount;
    // "AT&T" → key "at", "T-MOBILE" → "mobile": the full description names the kind when the key alone can't.
    const cat = guessCategory(key);
    out.push({
      key, name: titleCase(key), cycle: rhythm.cycle, amount: Math.round(amount * 100) / 100, lastDate: last.posted,
      nextDue: addCycle(last.posted, rhythm.cycle), count: steady.length, category: cat === 'other' ? guessCategory(plainWords(last.description)) : cat,
      charges: steady.slice(-6).map((t) => ({ date: t.posted, amount: -t.amount })),
      ...(Math.abs(amount - prev) >= 0.01 && Math.abs(amount - prev) / prev >= 0.02 ? { priceChange: { from: prev, to: amount, date: last.posted } } : {}),
    });
  }
  return out.sort((a, b) => b.amount - a.amount);
}

/** b inside a: anywhere for 5+ letters ("tmobile" has "mobile"), else only as whole words ("at" is not in "state farm"). */
const within = (a: string, b: string) => !!b && (a === b || (b.length >= 5 ? a.includes(b) : ` ${a} `.includes(` ${b} `)));
/** Is this transaction a charge of that bill? (the bank name you saved, or the bill's name) */
export function matchesItem(item: Pick<Item, 'merchant' | 'name'>, key: string): boolean {
  const k = key.toLowerCase().trim();
  const m = (item.merchant ?? '').toLowerCase().trim();
  if (m && (within(k, m) || within(m, k))) return true;
  const n = merchantKey(item.name);
  return !!n && n.length >= 4 && (within(k, n) || within(n, k));
}
