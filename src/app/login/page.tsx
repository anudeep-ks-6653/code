import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import LoginForm from "./LoginForm";

export default async function LoginPage() {
  if (await getCurrentUser()) redirect("/");
  return (
    <div className="login-wrap">
      <div className="box">
        <h1>Family Tree</h1>
        <LoginForm />
      </div>
    </div>
  );
}
