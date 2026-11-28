import { redirect } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { decideAuthorization } from "@/actions/oauth";
import { createClient } from "@/lib/supabase/server";
import { validateAuthorizeRequest, type AuthorizeParams } from "@/lib/oauth-authorize";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const metadata = { title: "Autorizar acesso · Pouporquinho" };

export default async function AuthorizePage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const raw = await searchParams;
  const params: AuthorizeParams = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === "string") params[key as keyof AuthorizeParams] = value;
  }

  // proxy.ts already sends logged-out users to /login?next=…; double-check.
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const result = await validateAuthorizeRequest(params);
  if (!result.ok) {
    if (result.kind === "redirect") redirect(result.url);
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-xl">Não foi possível autorizar</CardTitle>
          <CardDescription>{result.message}</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const { clientName, redirectUri } = result.value;
  const redirectHost = new URL(redirectUri).host;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-xl">
          <ShieldCheck className="size-5" />
          Autorizar acesso
        </CardTitle>
        <CardDescription>
          <strong className="text-foreground">{clientName}</strong> quer acessar sua conta do
          Pouporquinho ({user.email}).
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        <p>Se você aprovar, este aplicativo poderá:</p>
        <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
          <li>consultar despesas, receitas, orçamentos, investimentos e faturas;</li>
          <li>criar, editar e excluir lançamentos em seu nome.</li>
        </ul>
        <p className="text-muted-foreground">
          O acesso será enviado para <code className="text-xs text-foreground">{redirectHost}</code>.
          Só aprove se foi você quem iniciou esta conexão. Você pode revogá-la a qualquer momento em
          Configurações.
        </p>
      </CardContent>
      <form action={decideAuthorization}>
        {(
          [
            "response_type",
            "client_id",
            "redirect_uri",
            "code_challenge",
            "code_challenge_method",
            "state",
          ] as const
        ).map((field) =>
          params[field] ? (
            <input key={field} type="hidden" name={field} value={params[field]} />
          ) : null
        )}
        <CardFooter className="flex gap-2">
          <Button type="submit" name="decision" value="deny" variant="outline" className="flex-1">
            Negar
          </Button>
          <Button type="submit" name="decision" value="approve" className="flex-1">
            Aprovar
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}
