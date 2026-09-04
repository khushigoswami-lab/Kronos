import { z } from "zod";

const hexColor = z
  .string()
  .regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/, "Expected hex color");

const inches = z.number().finite();
const positiveInches = z.number().finite().min(0);

export const bboxSchema = z.object({
  x: inches,
  y: inches,
  w: positiveInches,
  h: positiveInches,
});

export const pointSchema = z.object({
  x: inches,
  y: inches,
});

export const fillSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("solid"), color: hexColor }),
  z.object({
    type: z.literal("gradient"),
    from: hexColor,
    to: hexColor,
    angle: z.number().finite().min(0).max(360),
  }),
]);

export const strokeSchema = z.object({
  color: hexColor,
  width: z.number().finite().min(0).max(20), // pt
});

export const presentationFontSpecSchema = z.object({
  family: z.string().min(1).max(64),
  size: z.number().int().min(4).max(200),
  weight: z.union([z.literal(400), z.literal(500), z.literal(600), z.literal(700)]),
  color: hexColor,
  italic: z.boolean().optional(),
  underline: z.boolean().optional(),
  lineSpacing: z.number().finite().min(0.5).max(5).optional(),
});

export const hAlign = z.enum(["left", "center", "right"]);
export const vAlign = z.enum(["top", "middle", "bottom"]);

export const presentationBackgroundSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("color"), value: hexColor }),
  z.object({
    type: z.literal("image"),
    assetId: z.string().optional(),
    url: z.string().optional(),
    fit: z.enum(["fill", "cover", "contain"]),
  }),
]);

// ── Presentation Elements ───────────────────────────────────────────────────

export const presentationRectElementSchema = z.object({
  id: z.string().min(1),
  type: z.literal("rect"),
  bbox: bboxSchema,
  fill: fillSchema,
  stroke: strokeSchema.optional(),
  cornerRadius: z.number().finite().min(0).optional(),
  rotation: z.number().finite().min(-360).max(360).optional(),
  opacity: z.number().finite().min(0).max(1).optional(),
});

export const presentationTextElementSchema = z.object({
  id: z.string().min(1),
  type: z.literal("text"),
  bbox: bboxSchema,
  text: z.string(),
  font: presentationFontSpecSchema,
  align: hAlign,
  verticalAlign: vAlign,
  rotation: z.number().finite().min(-360).max(360).optional(),
  fill: fillSchema.optional(),
  stroke: strokeSchema.optional(),
});

export const presentationImageElementSchema = z.object({
  id: z.string().min(1),
  type: z.literal("image"),
  bbox: bboxSchema,
  assetId: z.string().optional(),
  url: z.string().optional(),
  opacity: z.number().finite().min(0).max(1).optional(),
  rotation: z.number().finite().min(-360).max(360).optional(),
});

export const presentationLineElementSchema = z.object({
  id: z.string().min(1),
  type: z.literal("line"),
  from: pointSchema,
  to: pointSchema,
  stroke: strokeSchema,
});

export const presentationEllipseElementSchema = z.object({
  id: z.string().min(1),
  type: z.literal("ellipse"),
  bbox: bboxSchema,
  fill: fillSchema,
  stroke: strokeSchema.optional(),
  rotation: z.number().finite().min(-360).max(360).optional(),
});

export const presentationArrowElementSchema = z.object({
  id: z.string().min(1),
  type: z.literal("arrow"),
  from: pointSchema,
  to: pointSchema,
  stroke: strokeSchema,
});

export const presentationTableCellSchema = z.object({
  text: z.string(),
  font: presentationFontSpecSchema.optional(),
  fill: fillSchema.optional(),
  align: hAlign.optional(),
  verticalAlign: vAlign.optional(),
});

export const presentationTableElementSchema = z.object({
  id: z.string().min(1),
  type: z.literal("table"),
  bbox: bboxSchema,
  rows: z.number().int().min(1).max(50),
  cols: z.number().int().min(1).max(20),
  colWidths: z.array(z.number().finite()).optional(),
  rowHeights: z.array(z.number().finite()).optional(),
  cells: z.array(z.array(presentationTableCellSchema)),
  borderColor: hexColor.optional(),
  borderWidth: z.number().finite().min(0).max(20).optional(),
});

export const presentationMediaElementSchema = z.object({
  id: z.string().min(1),
  type: z.literal("media"),
  bbox: bboxSchema,
  assetId: z.string().optional(),
  url: z.string().optional(),
  mediaType: z.enum(["video", "audio"]).default("video"),
  posterAssetId: z.string().optional(),
  posterUrl: z.string().optional(),
  durationSeconds: z.number().optional(),
  autoPlay: z.boolean().optional(),
});

export const presentationElementSchema = z.discriminatedUnion("type", [
  presentationRectElementSchema,
  presentationTextElementSchema,
  presentationImageElementSchema,
  presentationLineElementSchema,
  presentationEllipseElementSchema,
  presentationArrowElementSchema,
  presentationTableElementSchema,
  presentationMediaElementSchema,
]);

export const presentationSlideDocumentSchema = z.object({
  id: z.string().optional(),
  title: z.string().optional(),
  masterLayoutId: z.string().nullable().optional(),
  displayOrder: z.number().int().min(0).default(0),
  background: presentationBackgroundSchema.default({ type: "color", value: "#FFFFFF" }),
  elements: z.array(presentationElementSchema).default([]),
});

export const presentationDocumentSchema = z.object({
  id: z.string().optional(),
  chapterId: z.string().min(1),
  name: z.string().min(1),
  description: z.string().optional(),
  slides: z.array(presentationSlideDocumentSchema),
});

export type PresentationElement = z.infer<typeof presentationElementSchema>;
export type PresentationTableElement = z.infer<typeof presentationTableElementSchema>;
export type PresentationMediaElement = z.infer<typeof presentationMediaElementSchema>;
export type PresentationTableCell = z.infer<typeof presentationTableCellSchema>;
export type PresentationSlideDocument = z.infer<typeof presentationSlideDocumentSchema>;
export type PresentationDocument = z.infer<typeof presentationDocumentSchema>;
export type PresentationBackground = z.infer<typeof presentationBackgroundSchema>;

