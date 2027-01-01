import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { FAMILY_NAME } from "@/lib/site";
import LoginForm from "./LoginForm";

export default async function LoginPage() {
  if (await getCurrentUser()) redirect("/");
  return (
    <div className="login-wrap">
      <div className="box login-card">
        <p className="eyebrow">Family record</p>
        <h1 className="display">{FAMILY_NAME}</h1>
        <p className="muted">Sign in to walk the tree. Admins can add and change members; everyone else can view.</p>
        <LoginForm />
      </div>
    </div>
  );
}
