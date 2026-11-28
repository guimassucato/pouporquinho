import { describe, expect, it } from "vitest";
import { summarizeByClassification } from "./category-classification";

const categories = [
  { id: "aluguel", nature: "fixed", priority: "essential" },
  { id: "mercado", nature: "variable", priority: "essential" },
  { id: "streaming", nature: "fixed", priority: "superfluous" },
  { id: "antiga", nature: null, priority: null },
];

describe("summarizeByClassification", () => {
  it("soma por natureza e prioridade, com percentuais do total", () => {
    const summary = summarizeByClassification(
      [
        { category_id: "aluguel", total: 2000 },
        { category_id: "mercado", total: 800 },
        { category_id: "streaming", total: 200 },
      ],
      categories
    );

    expect(summary.total).toBe(3000);
    expect(summary.byNature).toEqual([
      { key: "fixed", total: 2200, percent: (2200 / 3000) * 100 },
      { key: "variable", total: 800, percent: (800 / 3000) * 100 },
    ]);
    expect(summary.byPriority).toEqual([
      { key: "essential", total: 2800, percent: (2800 / 3000) * 100 },
      { key: "superfluous", total: 200, percent: (200 / 3000) * 100 },
    ]);
  });

  it("agrupa categorias sem classificação ou desconhecidas como unclassified", () => {
    const summary = summarizeByClassification(
      [
        { category_id: "aluguel", total: 100 },
        { category_id: "antiga", total: 50 },
        { category_id: "inexistente", total: 25 },
        { category_id: null, total: 25 },
      ],
      categories
    );

    expect(summary.total).toBe(200);
    expect(summary.byNature.at(-1)).toEqual({ key: "unclassified", total: 100, percent: 50 });
    expect(summary.byPriority.at(-1)).toEqual({ key: "unclassified", total: 100, percent: 50 });
  });

  it("ignora totais nulos ou zerados e retorna vazio sem gastos", () => {
    const summary = summarizeByClassification(
      [
        { category_id: "aluguel", total: null },
        { category_id: "mercado", total: 0 },
      ],
      categories
    );

    expect(summary).toEqual({ total: 0, byNature: [], byPriority: [] });
  });
});
