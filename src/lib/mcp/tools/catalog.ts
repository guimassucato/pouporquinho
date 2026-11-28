import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { categorySchema } from "@/lib/validations/categories";
import { paymentMethodSchema } from "@/lib/validations/payment-methods";
import { CATEGORY_COLORS, CATEGORY_ICONS, PAYMENT_METHOD_ICONS } from "@/lib/finance/icons";
import { CATEGORY_NATURES, CATEGORY_PRIORITIES } from "@/lib/finance/category-classification";
import {
  type McpContext,
  ToolError,
  assertNoDbError,
  resolveCategoryForUpdate,
  revalidate,
  tool,
  validate,
} from "../context";

const DEFAULT_PAYMENT_ICON: Record<string, string> = {
  cash: "banknote",
  debit: "wallet",
  credit: "credit-card",
  pix: "qr-code",
  other: "other",
};

export function registerCatalogTools(server: McpServer, ctx: McpContext) {
  server.registerTool(
    "list_categories",
    {
      title: "Listar categorias",
      description:
        "Lista as categorias de despesa e/ou receita do usuário. Categorias de despesa trazem nature (fixed/variable) e priority (essential/important/superfluous); null significa ainda não classificada.",
      inputSchema: {
        kind: z.enum(["expense", "income"]).optional().describe("Padrão: ambas"),
        includeArchived: z.boolean().default(false),
      },
      annotations: { readOnlyHint: true },
    },
    tool(async ({ kind, includeArchived }) => {
      let query = ctx.db
        .from("categories")
        .select("id, name, kind, nature, priority, is_archived")
        .eq("user_id", ctx.userId)
        .order("kind")
        .order("name");
      if (kind) query = query.eq("kind", kind);
      if (!includeArchived) query = query.eq("is_archived", false);

      const { data, error } = await query;
      assertNoDbError(error);
      return data;
    })
  );

  server.registerTool(
    "create_category",
    {
      title: "Criar categoria",
      description:
        "Cria uma nova categoria de despesa ou de receita. Para despesas (kind=expense), nature e priority são obrigatórios; para receitas são ignorados.",
      inputSchema: {
        name: z.string(),
        kind: z.enum(["expense", "income"]),
        icon: z
          .enum(Object.keys(CATEGORY_ICONS) as [string, ...string[]])
          .optional()
          .describe("Ícone. Padrão: other"),
        color: z.string().optional().describe("Cor hex (#RRGGBB). Padrão: escolhida automaticamente"),
        nature: z
          .enum(CATEGORY_NATURES)
          .optional()
          .describe("Natureza do gasto: fixed (fixo) ou variable (variável). Obrigatório para despesas"),
        priority: z
          .enum(CATEGORY_PRIORITIES)
          .optional()
          .describe(
            "Prioridade: essential (essencial), important (importante) ou superfluous (supérfluo). Obrigatório para despesas"
          ),
      },
    },
    tool(async (args) => {
      const { count } = await ctx.db
        .from("categories")
        .select("id", { count: "exact", head: true })
        .eq("user_id", ctx.userId);

      const data = validate(categorySchema, {
        name: args.name,
        kind: args.kind,
        icon: args.icon ?? "other",
        color: args.color ?? CATEGORY_COLORS[(count ?? 0) % CATEGORY_COLORS.length],
        nature: args.nature ?? null,
        priority: args.priority ?? null,
      });

      const { data: row, error } = await ctx.db
        .from("categories")
        .insert({ ...data, user_id: ctx.userId })
        .select("id, name, kind, nature, priority")
        .single();
      if (error?.code === "23505") {
        throw new ToolError(`Já existe uma categoria "${data.name}" desse tipo.`);
      }
      assertNoDbError(error);

      revalidate("/categories");
      return { created: row };
    })
  );

  server.registerTool(
    "update_category",
    {
      title: "Editar categoria",
      description:
        "Altera uma categoria existente (inclusive arquivada). Informe a categoria pelo nome ou id e apenas os campos que mudam. " +
        "Categorias de despesa só podem ser salvas com nature e priority definidos: se a categoria ainda não estiver classificada, envie os dois. " +
        "O tipo (despesa/receita) não pode ser alterado por aqui.",
      inputSchema: {
        category: z.string().describe("Nome ou id da categoria (veja list_categories)"),
        kind: z
          .enum(["expense", "income"])
          .optional()
          .describe("Só para desempatar quando o mesmo nome existe como despesa e como receita"),
        name: z.string().optional().describe("Novo nome"),
        icon: z.enum(Object.keys(CATEGORY_ICONS) as [string, ...string[]]).optional(),
        color: z.string().optional().describe("Cor hex (#RRGGBB)"),
        nature: z
          .enum(CATEGORY_NATURES)
          .optional()
          .describe("fixed (fixo) ou variable (variável). Só para despesas"),
        priority: z
          .enum(CATEGORY_PRIORITIES)
          .optional()
          .describe("essential (essencial), important (importante) ou superfluous (supérfluo). Só para despesas"),
        isArchived: z.boolean().optional().describe("true arquiva, false reativa"),
      },
    },
    tool(async (args) => {
      const current = await resolveCategoryForUpdate(ctx, args.category, args.kind);

      if (current.kind === "income" && (args.nature || args.priority)) {
        throw new ToolError(
          `"${current.name}" é uma categoria de receita; natureza e prioridade valem só para despesas.`
        );
      }

      const data = validate(categorySchema, {
        name: args.name ?? current.name,
        kind: current.kind,
        icon: args.icon ?? current.icon,
        color: args.color ?? current.color,
        nature: args.nature ?? current.nature,
        priority: args.priority ?? current.priority,
      });

      const { data: row, error } = await ctx.db
        .from("categories")
        .update({
          name: data.name,
          icon: data.icon,
          color: data.color,
          nature: data.nature ?? null,
          priority: data.priority ?? null,
          ...(args.isArchived !== undefined && { is_archived: args.isArchived }),
        })
        .eq("id", current.id)
        .eq("user_id", ctx.userId)
        .select("id, name, kind, icon, color, nature, priority, is_archived")
        .single();
      if (error?.code === "23505") {
        throw new ToolError(`Já existe uma categoria "${data.name}" desse tipo.`);
      }
      assertNoDbError(error);

      revalidate("/categories", "/dashboard", "/expenses");
      return { updated: row };
    })
  );

  server.registerTool(
    "list_payment_methods",
    {
      title: "Listar formas de pagamento",
      description:
        "Lista as formas de pagamento (cartões, conta, pix, dinheiro). Para cartões de crédito inclui dia de fechamento, vencimento e limite.",
      inputSchema: { includeArchived: z.boolean().default(false) },
      annotations: { readOnlyHint: true },
    },
    tool(async ({ includeArchived }) => {
      let query = ctx.db
        .from("payment_methods")
        .select("id, name, kind, closing_day, due_day, credit_limit, is_archived")
        .eq("user_id", ctx.userId)
        .order("name");
      if (!includeArchived) query = query.eq("is_archived", false);

      const { data, error } = await query;
      assertNoDbError(error);
      return data;
    })
  );

  server.registerTool(
    "create_payment_method",
    {
      title: "Criar forma de pagamento",
      description:
        "Cria uma forma de pagamento. Para cartão de crédito (kind=credit), closingDay e dueDay são obrigatórios.",
      inputSchema: {
        name: z.string(),
        kind: z.enum(["cash", "debit", "credit", "pix", "other"]),
        closingDay: z.number().int().min(1).max(31).optional().describe("Dia de fechamento da fatura"),
        dueDay: z.number().int().min(1).max(31).optional().describe("Dia de vencimento da fatura"),
        creditLimit: z.number().positive().optional(),
        icon: z.enum(Object.keys(PAYMENT_METHOD_ICONS) as [string, ...string[]]).optional(),
        color: z.string().optional().describe("Cor hex (#RRGGBB)"),
      },
    },
    tool(async (args) => {
      const data = validate(paymentMethodSchema, {
        name: args.name,
        kind: args.kind,
        icon: args.icon ?? DEFAULT_PAYMENT_ICON[args.kind],
        color: args.color ?? "#64748b",
        closingDay: args.closingDay ?? null,
        dueDay: args.dueDay ?? null,
        creditLimit: args.creditLimit ?? null,
      });

      const { data: row, error } = await ctx.db
        .from("payment_methods")
        .insert({
          user_id: ctx.userId,
          name: data.name,
          kind: data.kind,
          icon: data.icon,
          color: data.color,
          // Card-only fields, dropped for other kinds (same as the payment-methods action).
          closing_day: data.kind === "credit" ? (data.closingDay ?? null) : null,
          due_day: data.kind === "credit" ? (data.dueDay ?? null) : null,
          credit_limit: data.kind === "credit" ? (data.creditLimit ?? null) : null,
        })
        .select("id, name, kind, closing_day, due_day, credit_limit")
        .single();
      assertNoDbError(error);

      revalidate("/payment-methods");
      return { created: row };
    })
  );
}
