/** One shell argument for commands printed by bootstrap check and plan. */
export const shell = (s: string): string => (/^[\w@%+=:,./-]+$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`)
