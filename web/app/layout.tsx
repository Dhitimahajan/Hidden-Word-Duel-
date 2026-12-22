import "./style.css";
export const metadata = {
  title: "Hidden Word Duel",
  description: "A real-time word game for two.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
