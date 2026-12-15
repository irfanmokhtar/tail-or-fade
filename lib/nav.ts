export const NAV: { href: string; label: string; match: string[] }[] = [
  { href: '/', label: 'Flows', match: ['/stock/'] },
  { href: '/wallets', label: 'Traders', match: ['/wallet/'] },
  { href: '/lps', label: 'LPs', match: ['/lp/'] },
  { href: '/history', label: 'History', match: [] },
  { href: '/method', label: 'Method', match: [] },
];

/** Is the nav item at `href` the current section for `pathname`? */
export function navActive(pathname: string, href: string): boolean {
  if (pathname === href) return true;
  const item = NAV.find((n) => n.href === href);
  return !!item && item.match.some((prefix) => pathname.startsWith(prefix));
}
