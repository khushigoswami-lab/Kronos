-- Member dismisses the VP name approve/reject popup on their public profile form.
ALTER TABLE "ProfileSubmission" ADD COLUMN IF NOT EXISTS "decisionAcknowledgedAt" TIMESTAMP(3);
