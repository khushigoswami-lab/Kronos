-- Enable all standard BNI meeting slides by default across all chapters,
-- matching Kronos's complete meeting presentation deck flow.
-- Leaves traffic lights, blank template, and sponsor video upload placeholders
-- disabled until configured.

UPDATE "SlideDefinition"
SET "isEnabled" = true
WHERE "slideKey" NOT IN (
  'slide_traffic_lights_board',
  'slide_99_blank_template',
  'slide_05b_title_sponsor_video',
  'slide_07a_silver_sponsor_a_video',
  'slide_07b_silver_sponsor_b_video',
  'slide_07c_silver_sponsor_c_video',
  'slide_07d_silver_sponsor_d_video',
  'slide_07e_silver_sponsor_e_video',
  'slide_07f_silver_sponsor_f_video',
  'slide_26_video',
  'slide_40_gold_sponsor_video'
)
AND "isCustom" = false;
