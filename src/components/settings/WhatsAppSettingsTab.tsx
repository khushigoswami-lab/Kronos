"use client";

import { useEffect, useState } from "react";
import { useChapterContext } from "@/contexts/ChapterContext";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
        <CardTitle>WhatsApp Cloud API</CardTitle>
        <CardDescription>
          Tokens stay on the server. {cloudEnabled ? "Cloud send is enabled." : "Set WHATSAPP_CLOUD_ENABLED=true to send via Meta."} Without credentials the app still offers wa.me links.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="wa-phone-id">Phone number ID</Label>
          <Input
            id="wa-phone-id"
            value={phoneNumberId}
            onChange={(e) => setPhoneNumberId(e.target.value)}
            autoComplete="off"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="wa-token">Access token {tokenConfigured ? "(saved — enter a new value to replace)" : ""}</Label>
          <Input
            id="wa-token"
            type="password"
            value={accessToken}
            onChange={(e) => setAccessToken(e.target.value)}
            autoComplete="new-password"
            placeholder={tokenConfigured ? "••••••••" : ""}
          />
        </div>
        <Button onClick={handleSave} disabled={saving}>
          Save
        </Button>
      </CardContent>
    </Card>
  );
}
