"use client";

import { Suspense } from "react";
import { Loader2 } from "lucide-react";
import { PurchaseStub } from "@/components/onboarding/PurchaseStub";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useChapterContext } from "@/contexts/ChapterContext";
import { useSession } from "next-auth/react";

function BillingPurchase() {
  const { data: session } = useSession();
  const { selectedChapter } = useChapterContext();
  const chapterId = selectedChapter?.id ?? session?.user?.chapterId ?? null;

  if (!chapterId) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" aria-hidden="true" />
      </div>
    );
  }

  return (
    <Suspense fallback={null}>
      <PurchaseStub purchaseContext="addon" chapterIdOverride={chapterId} />
    </Suspense>
  );
}

export default function ChapterBillingPage() {
  return (
    <div className="space-y-4 max-w-3xl mx-auto">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Billing & modules</h1>
        <p className="text-muted-foreground">
          Purchase available modules, renew selected modules or request optional setup support.
        </p>
      </div>
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-lg">Available modules</CardTitle>
          <CardDescription>
            Review the server quote, apply an eligible voucher, then choose a supported payment method in Zoho.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <BillingPurchase />
        </CardContent>
      </Card>
    </div>
  );
}
