import { shell } from "@/lib/platform";
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (<html><head><script dangerouslySetInnerHTML={{ __html: shell.stampScript }} /></head><body>{children}</body></html>);
}
