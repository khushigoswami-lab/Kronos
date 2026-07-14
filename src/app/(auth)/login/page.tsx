import { Metadata } from "next";
import { LoginForm } from "@/components/forms/LoginForm";

export const metadata: Metadata = {
  title: "Sign In | BNI Chapter Management",
  description: "Sign in to your BNI Chapter Management account",
};

export default function LoginPage() {
  return <LoginForm />;
}
