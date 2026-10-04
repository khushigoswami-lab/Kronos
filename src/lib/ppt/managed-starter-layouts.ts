import type {MasterLayoutDocument} from "./master-layout";

export function planManagedStarterLayouts(_input: {
  slides: readonly {slideKey:string;templateKey:string|null}[];
  roleMappings: readonly {slideId:string;templateKey:string|null}[];
}): {catalogId:string;name:string;document:MasterLayoutDocument;slideKeys:string[]}[] {
  return [];
}
