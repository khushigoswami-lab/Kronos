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

        <div className="flex flex-col items-center gap-1.5 pt-2 text-center">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">
            Powered by TechnoDoc Solutions
          </p>
          <a
            href="https://technodoc.in"
            target="_blank"
            rel="noopener noreferrer"
            className="transition-transform hover:scale-105"
            title="TechnoDoc Solutions"
          >
            <img
              src="/images/TechnoDoc-Logo.png"
              alt="TechnoDoc Solutions"
              className="h-8 w-auto object-contain bg-white rounded p-1 shadow-sm opacity-85 hover:opacity-100 transition-opacity"
            />
          </a>
        </div>
      </div>
    </div>
  );
}

