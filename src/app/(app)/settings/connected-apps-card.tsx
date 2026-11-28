"use client";

import { useTransition } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { revokeOAuthGrant } from "@/actions/oauth";
import { formatDate } from "@/lib/finance/format";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export type ConnectedAppRow = {
  id: string;
  client_name: string;
  last_used_at: string | null;
  created_at: string;
};

export function ConnectedAppsCard({ apps }: { apps: ConnectedAppRow[] }) {
  const [isPending, startTransition] = useTransition();

  function handleRevoke(app: ConnectedAppRow) {
    if (!confirm(`Desconectar "${app.client_name}"? O app perderá o acesso imediatamente.`)) {
      return;
    }
    startTransition(async () => {
      const result = await revokeOAuthGrant(app.id);
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      toast.success("App desconectado");
    });
  }

  return (
    <Card className="max-w-md">
      <CardHeader>
        <CardTitle className="text-base">Apps conectados (OAuth)</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">
          Apps como o Claude podem se conectar ao endpoint{" "}
          <code className="text-xs">/api/mcp</code> pedindo sua autorização, sem precisar de
          token manual.
        </p>
        {apps.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum app conectado.</p>
        ) : (
          <ul className="flex flex-col divide-y rounded-md border">
            {apps.map((app) => (
              <li key={app.id} className="flex items-center justify-between gap-2 p-3">
                <div className="flex flex-col">
                  <span className="text-sm font-medium">{app.client_name}</span>
                  <span className="text-xs text-muted-foreground">
                    conectado em {formatDate(app.created_at.slice(0, 10))}
                    {app.last_used_at &&
                      ` · renovado em ${formatDate(app.last_used_at.slice(0, 10))}`}
                  </span>
                </div>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  disabled={isPending}
                  onClick={() => handleRevoke(app)}
                  aria-label="Desconectar"
                >
                  <Trash2 className="text-destructive" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
