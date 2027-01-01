import { requireUser } from "@/lib/auth";
import PasswordForm from "./PasswordForm";

export default async function AccountPage() {
  const user = await requireUser();
  return (
    <div className="page">
      <h1>Your account</h1>
      <p>
        Signed in as <strong>{user.username}</strong> ({user.role}).
      </p>
      <PasswordForm />
    </div>
  );
}
