import { Metadata } from "next";
import { LoginForm } from "@/components/forms/LoginForm";

export const metadata: Metadata = {
  title: "Sign In | BNI TLR Tracker",
  description: "Sign in to your BNI TLR Tracker account",
};

export default function LoginPage() {
  return <LoginForm />;
}
