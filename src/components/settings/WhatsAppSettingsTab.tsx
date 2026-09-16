"use client";

import { useEffect, useState } from "react";
import { useChapterContext } from "@/contexts/ChapterContext";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MessageSquare, Loader2, Save } from "lucide-react";
import { toast } from "sonner";

export function WhatsAppSettingsTab() {
  const { selectedChapterId } = useChapterContext();
  const [phoneNumberId, setPhoneNumberId] = useState("");
  const [accessToken, setAccessToken] = useState("");
  const [tokenConfigured, setTokenConfigured] = useState(false);
  const [cloudEnabled, setCloudEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!selectedChapterId) {
      setLoading(false);
      return;
    }
    void (async () => {
      try {
        const res = await fetch(`/api/chapters/${selectedChapterId}/whatsapp-settings`);
        if (!res.ok) throw new Error("Failed to load");
        const json = (await res.json()) as {
          data: {
            phoneNumberId: string | null;
            tokenConfigured: boolean;
            cloudEnabled: boolean;
          };
        };
        setPhoneNumberId(json.data.phoneNumberId ?? "");
        setTokenConfigured(json.data.tokenConfigured);
        setCloudEnabled(json.data.cloudEnabled);
      } catch {
        toast.error("Failed to load WhatsApp settings");
      } finally {
        setLoading(false);
      }
    })();
  }, [selectedChapterId]);

  if (!selectedChapterId) {
    return (
      <Card>
        <CardContent className="py-8 text-center text-muted-foreground">
          Select a chapter to configure WhatsApp.
        </CardContent>
      </Card>
    );
  }

  if (loading) {
    return (
      <Card>
        <CardContent className="py-8 text-center text-muted-foreground">Loading…</CardContent>
      </Card>
    );
  }

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await fetch(`/api/chapters/${selectedChapterId}/whatsapp-settings`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phoneNumberId: phoneNumberId || undefined,
          accessToken: accessToken || undefined,
        }),
      });
      if (!res.ok) throw new Error("Save failed");
      setAccessToken("");
      setTokenConfigured(true);
      toast.success("WhatsApp settings saved");
    } catch {
      toast.error("Could not save WhatsApp settings");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-primary/10 text-primary border border-primary/20 shrink-0">
            <MessageSquare className="h-5 w-5" />
          </div>
          <div>
            <CardTitle>WhatsApp Cloud API</CardTitle>
            <CardDescription>
              {cloudEnabled
                ? "Direct Meta Cloud API messaging is active for chapter reminders and report links."
                : "Set up Meta credentials for automated meeting reminders and report links. Without credentials, wa.me links are used."}
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2 max-w-lg">
          <Label htmlFor="wa-phone-id" className="font-medium">Phone number ID</Label>
          <Input
            id="wa-phone-id"
            value={phoneNumberId}
            onChange={(e) => setPhoneNumberId(e.target.value)}
            autoComplete="off"
            placeholder="e.g. 106548792345678"
          />
        </div>
        <div className="space-y-2 max-w-lg">
          <Label htmlFor="wa-token" className="font-medium">
            Access token {tokenConfigured ? "(saved — enter a new value to replace)" : ""}
          </Label>
          <Input
            id="wa-token"
            type="password"
            value={accessToken}
            onChange={(e) => setAccessToken(e.target.value)}
            autoComplete="new-password"
            placeholder={tokenConfigured ? "••••••••••••••••" : "Paste Meta Cloud API token"}
          />
          <p className="text-xs text-muted-foreground">
            Tokens are securely stored encrypted on the server.
          </p>
        </div>
        <div className="flex justify-end pt-4 mt-6 border-t border-border">
          <Button onClick={handleSave} disabled={saving} className="gap-2">
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            Save WhatsApp Settings
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
