/** Marks the league for the header, which highlights it without reading the URL. */
export default function NflLayout({ children }: { children: React.ReactNode }) {
  return <div data-league-root="nfl">{children}</div>;
}
