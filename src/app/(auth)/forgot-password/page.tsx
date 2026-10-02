import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
} from "@/components/ui/card";

export default function ForgotPasswordPage() {
  return (
    <Card>
      <CardHeader className="space-y-1">
        <h1 className="text-2xl font-semibold text-center">Password help</h1>
        <CardDescription className="text-center">
          Password resets are handled by your chapter administrator.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm text-muted-foreground">
        <p>Contact the administrator for your BNI chapter and ask for a password reset.</p>
        <ol className="list-decimal space-y-2 pl-5">
          <li>Your administrator uses the existing Admin Users reset control.</li>
          <li>They provide the temporary password through the approved secure handoff.</li>
          <li>Return here to sign in with the password they provide.</li>
        </ol>
        <p>
          For security, this page does not request an email address, confirm whether an account exists, and does not change passwords.
        </p>
      </CardContent>
      <CardFooter>
        <Button asChild className="w-full">
          <Link href="/login">Back to sign in</Link>
        </Button>
      </CardFooter>
    </Card>
  );
}
