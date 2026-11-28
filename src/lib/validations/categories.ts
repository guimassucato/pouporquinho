import { z } from "zod";
import { CATEGORY_NATURES, CATEGORY_PRIORITIES } from "@/lib/finance/category-classification";

export const categorySchema = z
  .object({
    name: z.string().trim().min(1, "Informe um nome").max(60),
    kind: z.enum(["expense", "income"]),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Cor inválida"),
    icon: z.string().min(1, "Selecione um ícone"),
    nature: z.enum(CATEGORY_NATURES).nullable().optional(),
    priority: z.enum(CATEGORY_PRIORITIES).nullable().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.kind !== "expense") return;
    if (!data.nature) {
      ctx.addIssue({ code: "custom", path: ["nature"], message: "Selecione a natureza" });
    }
    if (!data.priority) {
      ctx.addIssue({ code: "custom", path: ["priority"], message: "Selecione a prioridade" });
    }
  })
  // Receitas nunca são classificadas (constraint categories_income_no_classification).
  .transform((data) =>
    data.kind === "income" ? { ...data, nature: null, priority: null } : data
  );

export type CategoryInput = z.infer<typeof categorySchema>;
