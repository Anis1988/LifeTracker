import { providerOf, type Provider } from './model.ts';

/**
 * 🗝️ Every key/setting the server functions read (Settings → Keys on the server). Plain TS shared by the app and the
 * Deno functions: the api `status` action adds `set` (true/false) with `keyStates(env)`; values never leave the server.
 * All of them live in Supabase → Edge Functions → Secrets (the deploy workflow doesn't pass any). SUPABASE_URL and
 * SUPABASE_SERVICE_ROLE_KEY are Supabase's own (built in), so they aren't listed.
 */
export interface KeyInfo {
  id: string;
  name: string;
  env: string[]; // every name shown
  need?: string[]; // the ones that must be set (default: all of `env`)
  min?: number; // shortest accepted value (LT_SECRET_KEY: 16)
  optional?: boolean; // "○ Optional" instead of "○ Missing" when not set
  for: string;
  url: string; // where to get it ("How" for a random text you make yourself)
  random?: boolean; // any long random text: no outside sign-up
}
export interface KeyState extends Omit<KeyInfo, 'need' | 'min'> { set: boolean }

export const SECRETS_URL = 'https://supabase.com/dashboard/project/_/functions/secrets';
const HOW = 'https://supabase.com/docs/guides/functions/secrets';
const ai = (p: Provider, url: string, text: string): KeyInfo => {
  const x = providerOf(p);
  return { id: p, name: `${x.name} (${x.paid ? 'paid' : 'free'} AI)`, env: [x.env], optional: p !== 'gemini', for: text, url };
};

export const KEYS: KeyInfo[] = [
  { id: 'secret', name: 'Secret key', env: ['LT_SECRET_KEY'], min: 16, random: true, url: HOW, for: '🔐 Locks your Google sign-in and bank link on the server, and links your phone for texts. Any long random text (16+ letters).' },
  { id: 'cron', name: 'Morning run secret', env: ['CRON_SECRET'], random: true, url: HOW, for: '⏰ Only the database’s timer may start the morning run and the email checks. Any random text, the same as lt_cron_secret in Supabase → Vault.' },
  { id: 'site', name: 'Website address', env: ['SITE_URL'], url: HOW, for: '🌐 Where Google sends you back after signing in, links in emails, and the only site allowed to call the server.' },
  { id: 'allowed', name: 'Who may use it', env: ['LT_ALLOWED_EMAILS'], url: HOW, for: '👤 Your email (or a comma list): only these accounts can use the bank, Google and AI parts. Empty = anyone with an account.' },
  ai('gemini', 'https://aistudio.google.com/apikey', '🤖 Reads bills, receipts and documents, searches your name online and Nearby. Free, first in line.'),
  ai('groq', 'https://console.groq.com/keys', '🤖 A second free AI, used when Gemini is over its daily limit or can’t read something.'),
  ai('openrouter', 'https://openrouter.ai/keys', '🤖 A third free AI (free models only).'),
  ai('claude', 'https://console.anthropic.com/settings/keys', '💳 Paid, last in line: only when the free AIs are over their limit, not set up, can’t read the file, or fail.'),
  { id: 'google', name: 'Google sign-in', env: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'], url: 'https://console.cloud.google.com/apis/credentials', for: '📅 Connects Google Calendar and Gmail (bills, receipts, appointments, extra Gmail accounts). An OAuth “Web application” client.' },
  { id: 'email', name: 'Resend (emails to you)', env: ['RESEND_API_KEY', 'RESEND_FROM'], need: ['RESEND_API_KEY'], optional: true, url: 'https://resend.com/api-keys', for: '✉️ Your one automatic email and “Send my week now”. Free at resend.com; RESEND_FROM (your sender address) is optional.' },
];

/** Is this key set? `read` = the server's own env reader (`env` in server.ts); only true/false comes out. */
export const keySet = (k: KeyInfo, read: (name: string) => string) => (k.need ?? k.env).every((e) => read(e).length >= (k.min ?? 1));
export const keyStates = (read: (name: string) => string): KeyState[] => KEYS.map((k) => ({
  id: k.id, name: k.name, env: k.env, optional: k.optional, for: k.for, url: k.url, random: k.random, set: keySet(k, read),
}));
