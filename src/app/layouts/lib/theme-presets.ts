export interface ColorPreset {
  name: string;
  colorPrimary: string;
  colorSecondary: string;
  colorAccent: string;
  colorText: string;
  colorBackground: string;
}

export const COLOR_PRESETS: ColorPreset[] = [
  {
    name: "BNI Classic",
    colorPrimary: "#C41230",
    colorSecondary: "#1A1A2E",
    colorAccent: "#F5A623",
    colorText: "#FFFFFF",
    colorBackground: "#1A1A2E",
  },
  {
    name: "Ocean",
    colorPrimary: "#0077B6",
    colorSecondary: "#023E8A",
    colorAccent: "#48CAE4",
    colorText: "#FFFFFF",
    colorBackground: "#03045E",
  },
  {
    name: "Slate",
    colorPrimary: "#334155",
    colorSecondary: "#1E293B",
    colorAccent: "#38BDF8",
    colorText: "#F1F5F9",
    colorBackground: "#0F172A",
  },
  {
    name: "Forest",
    colorPrimary: "#166534",
    colorSecondary: "#14532D",
    colorAccent: "#4ADE80",
    colorText: "#F0FDF4",
    colorBackground: "#052E16",
  },
  {
    name: "Royal",
    colorPrimary: "#4C1D95",
    colorSecondary: "#3730A3",
    colorAccent: "#A78BFA",
    colorText: "#EDE9FE",
    colorBackground: "#1E1B4B",
  },
  {
    name: "Ember",
    colorPrimary: "#9A3412",
    colorSecondary: "#7C2D12",
    colorAccent: "#FB923C",
    colorText: "#FFF7ED",
    colorBackground: "#431407",
  },
  {
    name: "Midnight",
    colorPrimary: "#1E293B",
    colorSecondary: "#0F172A",
    colorAccent: "#94A3B8",
    colorText: "#F8FAFC",
    colorBackground: "#020617",
  },
  {
    name: "Gold",
    colorPrimary: "#92400E",
    colorSecondary: "#78350F",
    colorAccent: "#FCD34D",
    colorText: "#FFFBEB",
    colorBackground: "#451A03",
  },
];
