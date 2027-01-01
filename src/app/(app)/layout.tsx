import Link from "next/link";
import { logout } from "@/actions/auth";
import { requireUser } from "@/lib/auth";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const isAdmin = user.role === "admin";
  return (
    <>
      <header className="app-header">
        <Link href="/" className="brand">
          Family Tree
        </Link>
        <nav aria-label="Main">
          <Link href="/">Tree</Link>
          {isAdmin && <Link href="/removed">Removed</Link>}
          {isAdmin && <Link href="/users">Users</Link>}
          {isAdmin && <Link href="/import">Import / export</Link>}
          <Link href="/account" title={`Signed in as ${user.username}`}>
            Account
          </Link>
          <form action={logout}>
            <button type="submit" className="link">
              Sign out
            </button>
          </form>
        </nav>
      </header>
      <main>{children}</main>
    </>
  );
}
