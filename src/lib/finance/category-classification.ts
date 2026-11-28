export const CATEGORY_NATURES = ["fixed", "variable"] as const;
export const CATEGORY_PRIORITIES = ["essential", "important", "superfluous"] as const;

export type CategoryNature = (typeof CATEGORY_NATURES)[number];
export type CategoryPriority = (typeof CATEGORY_PRIORITIES)[number];

export const NATURE_LABELS: Record<CategoryNature, string> = {
  fixed: "Fixo",
  variable: "Variável",
};

export const PRIORITY_LABELS: Record<CategoryPriority, string> = {
  essential: "Essencial",
  important: "Importante",
  superfluous: "Supérfluo",
};

export const UNCLASSIFIED_LABEL = "Não definido";

/**
 * Cores dos segmentos no dashboard (light / dark), validadas para daltonismo
 * com a paleta categórica de referência. Texto nunca usa essas cores.
 */
export const NATURE_COLOR_CLASSES: Record<CategoryNature, string> = {
  fixed: "bg-[#6a4ce2] dark:bg-[#9887ef]",
  variable: "bg-[#f2a600] dark:bg-[#d28e05]",
};

export const PRIORITY_COLOR_CLASSES: Record<CategoryPriority, string> = {
  essential: "bg-[#257de0] dark:bg-[#338ced]",
  important: "bg-[#00b894] dark:bg-[#00a888]",
  superfluous: "bg-[#f47230] dark:bg-[#e76624]",
};

export const UNCLASSIFIED_COLOR_CLASS = "bg-muted-foreground/40";

export function isCategoryNature(value: unknown): value is CategoryNature {
  return CATEGORY_NATURES.includes(value as CategoryNature);
}

export function isCategoryPriority(value: unknown): value is CategoryPriority {
  return CATEGORY_PRIORITIES.includes(value as CategoryPriority);
}

export type ClassificationSlice<K extends string> = {
  key: K | "unclassified";
  total: number;
  percent: number;
};

export type ClassificationSummary = {
  total: number;
  byNature: ClassificationSlice<CategoryNature>[];
  byPriority: ClassificationSlice<CategoryPriority>[];
};

type ClassifiedCategory = {
  id: string;
  nature: string | null;
  priority: string | null;
};

function toSlices<K extends string>(
  keys: readonly K[],
  totals: Map<K | "unclassified", number>,
  grandTotal: number
): ClassificationSlice<K>[] {
  const ordered: (K | "unclassified")[] = [...keys, "unclassified"];
  return ordered
    .map((key) => {
      const total = totals.get(key) ?? 0;
      return {
        key,
        total,
        percent: grandTotal > 0 ? (total / grandTotal) * 100 : 0,
      };
    })
    .filter((slice) => slice.total > 0);
}

/**
 * Soma os gastos do mês por natureza e por prioridade da categoria.
 * Gastos sem categoria conhecida ou com categoria não classificada vão para "unclassified".
 */
export function summarizeByClassification(
  expensesByCategory: { category_id: string | null; total: number | null }[],
  categories: ClassifiedCategory[]
): ClassificationSummary {
  const categoryById = new Map(categories.map((c) => [c.id, c]));
  const natureTotals = new Map<CategoryNature | "unclassified", number>();
  const priorityTotals = new Map<CategoryPriority | "unclassified", number>();
  let total = 0;

  for (const row of expensesByCategory) {
    const amount = row.total ?? 0;
    if (amount <= 0) continue;
    total += amount;

    const category = row.category_id ? categoryById.get(row.category_id) : undefined;
    const nature = isCategoryNature(category?.nature) ? category.nature : "unclassified";
    const priority = isCategoryPriority(category?.priority) ? category.priority : "unclassified";

    natureTotals.set(nature, (natureTotals.get(nature) ?? 0) + amount);
    priorityTotals.set(priority, (priorityTotals.get(priority) ?? 0) + amount);
  }

  return {
    total,
    byNature: toSlices(CATEGORY_NATURES, natureTotals, total),
    byPriority: toSlices(CATEGORY_PRIORITIES, priorityTotals, total),
  };
}
