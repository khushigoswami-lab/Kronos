import Link from "next/link";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-background py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full space-y-8">
        <div className="text-center">
          <div className="flex justify-center">
            <div className="w-16 h-16 bg-primary rounded-full flex items-center justify-center">
              <span className="text-primary-foreground font-bold text-2xl">BNI</span>
            </div>
          </div>
          <h1 className="mt-4 text-3xl font-bold text-foreground">BNI Chapter Management</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Meeting, Scoring &amp; Slide Management for BNI Chapters
          </p>
        </div>

        {children}

        <p className="text-center text-sm text-muted-foreground">
          Want to see how it works?{" "}
          <Link
            href="/demo"
            className="text-primary font-medium hover:underline"
          >
            Watch demo &amp; request login
          </Link>
        </p>
      </div>
    </div>
  );
}

