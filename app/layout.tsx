export const metadata = { title: "Radar Casas King", icons: { icon: "/radar/logo-64.png", apple: "/radar/logo-128.png" } };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body style={{ margin: 0 }}>{children}</body>
    </html>
  );
}
