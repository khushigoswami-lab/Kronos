import { redirect } from "next/navigation";

/**
 * Legacy marketing URL. Public landing now lives at `/`.
 */
export default function WelcomePage() {
  redirect("/");
}
