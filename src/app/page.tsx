import Link from "next/link";

export default function Home() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background">
      <div className="text-center">
        <h1 className="text-4xl font-bold text-bni-red mb-4">
          BNI TLR Tracker
        </h1>
        <p className="text-muted-foreground mb-8">
          Traffic Light Report tracking system for BNI chapters
        </p>
        <Link
          href="/login"
          className="inline-flex items-center justify-center rounded-md bg-bni-red px-6 py-3 text-sm font-medium text-white hover:bg-bni-red-dark transition-colors"
        >
          Sign In
        </Link>
      </div>
    </div>
  );
}
