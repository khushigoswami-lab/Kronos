import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
} from "@/components/ui/card";
import { getSupportEmail } from "@/lib/branding";

export default function ForgotPasswordPage() {
  const supportEmail = getSupportEmail() || "support@letsdoitsmartly.com";

  return (
    <Card>
      <CardHeader className="space-y-1">
        <h1 className="text-2xl font-semibold text-center">Password help</h1>
        <CardDescription className="text-center">
          Password resets are completed by a platform administrator.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm text-muted-foreground">
        <p>
          Ask your chapter administrator to pass your password-reset request to
          the platform administrator.
        </p>
        <ol className="list-decimal space-y-2 pl-5">
          <li>
            The platform administrator arranges a temporary password through
            the approved secure handoff.
          </li>
          <li>Return here to sign in with the password they provide.</li>
        </ol>
        <p>If you cannot reach your chapter administrator, contact support.</p>
      </CardContent>
      <CardFooter className="flex flex-col gap-3">
        <Button asChild variant="outline" className="w-full">
          <a href={`mailto:${supportEmail}`}>Contact support</a>
        </Button>
        <Button asChild className="w-full">
          <Link href="/login">Back to sign in</Link>
        </Button>
      </CardFooter>
    </Card>
  );
}
