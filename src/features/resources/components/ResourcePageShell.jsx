export default function ResourcePageShell({
  children,
  mainClassName = 'min-h-screen bg-background text-foreground',
  contentClassName = 'mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8'
}) {
  return (
    <main className={mainClassName}>
      <div className={contentClassName}>
        {children}
      </div>
    </main>
  );
}
