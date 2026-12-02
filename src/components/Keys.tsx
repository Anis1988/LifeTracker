import type { KeyState } from '../../supabase/functions/_shared/keys.ts';

/**
 * 🗝️ Keys on the server (Settings → Keys on the server, and the Guide with made-up rows): each key/setting the server
 * functions read, with ✓ Set up / ○ Missing / ○ Optional, what it's for, its env names and where to get it. Only
 * true/false comes from the server (api `status` → `keyList`), never a value. `example` = the Guide (links can't be focused).
 */
export function KeyRows({ keys, example }: { keys: KeyState[]; example?: boolean }) {
  return (
    <ul aria-label="Keys on the server">
      {keys.map((k) => (
        <li key={k.id} className="field py-3">
          <div className="flex items-start justify-between gap-2">
            <p className="min-w-0 text-[15px] font-semibold text-slate-800 dark:text-slate-100">{k.name}</p>
            <KeyBadge k={k} />
          </div>
          <p className="mt-0.5 text-xs leading-snug text-slate-500 dark:text-slate-400">{k.for}</p>
          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
            <code className="num min-w-0 break-all text-[11.5px] text-slate-600 dark:text-slate-300">{k.env.join(' + ')}</code>
            {!k.set && (
              <a className="btn !min-h-[44px] !px-3 text-xs" href={k.url} target="_blank" rel="noreferrer" tabIndex={example ? -1 : undefined}>
                {k.random ? 'How' : 'Get key'} <span aria-hidden="true">↗</span>
              </a>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

function KeyBadge({ k }: { k: KeyState }) {
  const [cls, text] = k.set
    ? ['border-emerald-300 bg-emerald-50/70 text-emerald-800 dark:border-emerald-700/70 dark:bg-emerald-400/10 dark:text-emerald-200', '✓ Set up']
    : k.optional
      ? ['border-slate-900/10 text-slate-500 dark:border-white/10 dark:text-slate-400', '○ Optional']
      : ['border-amber-300 bg-amber-50/70 text-amber-800 dark:border-amber-700/70 dark:bg-amber-400/10 dark:text-amber-200', '○ Missing'];
  return <span className={`chip ${cls}`}>{text}</span>;
}

/** "8 of 10 set up · 1 missing" (the Settings square's line). */
export function keysLine(keys: KeyState[]): { text: string; missing: number } {
  const set = keys.filter((k) => k.set).length;
  const missing = keys.filter((k) => !k.set && !k.optional).length;
  return { text: `${set} of ${keys.length} set up${missing ? ` · ${missing} missing` : ''}`, missing };
}
