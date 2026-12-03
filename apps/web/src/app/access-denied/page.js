import Link from "next/link";

export default function AccessDeniedPage() {
  return (
    <main className="mx-auto max-w-lg p-6">
      <h1 className="font-display text-2xl font-semibold">Access Denied</h1>
      <p className="mt-2 text-foreground-muted">Your account does not have permission to access the dashboard.</p>
      <Link href="/" className="mt-4 inline-block text-primary hover:underline">Return home</Link>
    </main>
  );
}
