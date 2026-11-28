-- Classificação das categorias de despesa: natureza (fixo/variável) e prioridade.
-- Colunas anuláveis: categorias existentes ficam "não definidas" até o usuário editar.
-- A obrigatoriedade para novas categorias de despesa é garantida pela aplicação.

alter table public.categories
  add column nature text check (nature in ('fixed', 'variable')),
  add column priority text check (priority in ('essential', 'important', 'superfluous'));

-- Categorias de receita nunca são classificadas.
alter table public.categories
  add constraint categories_income_no_classification
  check (kind = 'expense' or (nature is null and priority is null));
