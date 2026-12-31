/** Marks the league for the header, which highlights it without reading the URL. */
export default function CollegeLayout({ children }: { children: React.ReactNode }) {
  return <div data-league-root="college">{children}</div>;
}
