"use client";

import { useCallback, useEffect, useState } from "react";
import {
  type Column,
  DataTable,
  Pagination,
} from "@/components/dashboard/data-table";
import {
  allValue,
  FilterPills,
  SearchField,
  Toolbar,
} from "@/components/dashboard/filters";
import { PageHeader } from "@/components/dashboard/page-header";
import {
  useDebounced,
  usePagedList,
} from "@/components/dashboard/use-paged-list";
import { InviteLinkDialog } from "@/components/invite-link";
import { InviteOwnerDialog } from "@/components/invite-owner-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  getOwnerInviteLink,
  invitationStatusLabels,
  listOwnerInvites,
  type OwnerInvitation,
  type OwnerInvitationStatus,
  resendOwnerInvite,
} from "@/lib/owner-invites";
import { formatMoney } from "@/lib/plans";

const pageSize = 20;

type StatusFilter = OwnerInvitationStatus | typeof allValue;

const statusOptions: { value: StatusFilter; label: string }[] = [
  { value: allValue, label: "Todas" },
  { value: "PENDING", label: "Pendientes" },
  { value: "ACCEPTED", label: "Aceptadas" },
  { value: "EXPIRED", label: "Vencidas" },
];

const statusStyles: Record<OwnerInvitationStatus, string> = {
  PENDING: "border-amber-200 bg-amber-50 text-amber-800",
  ACCEPTED: "border-emerald-200 bg-emerald-50 text-emerald-800",
  EXPIRED: "border-zinc-200 bg-zinc-50 text-zinc-700",
};

const dateFormat = new Intl.DateTimeFormat("es-NI", {
  dateStyle: "medium",
  timeStyle: "short",
});

/**
 * Invitations sent to store owners, for admins and super admins: the email,
 * the plan paid for, the bank transfer receipt and whether it was used.
 */
export function OwnerInvitations() {
  const [status, setStatus] = useState<StatusFilter>(allValue);
  const [search, setSearch] = useState("");
  const query = useDebounced(search.trim());
  const [page, setPage] = useState(1);

  // A new search starts from the first page.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the query changes.
  useEffect(() => {
    setPage(1);
  }, [query]);

  const load = useCallback(
    (nextPage: number) =>
      listOwnerInvites({
        page: nextPage,
        pageSize,
        status: status === allValue ? undefined : status,
        q: query || undefined,
      }),
    [status, query],
  );
  const { result, loading, error, reload } = usePagedList(
    load,
    page,
    "No se pudieron cargar las invitaciones.",
  );

  // The invitation a button is working on, so only its buttons wait.
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [shown, setShown] = useState<{
    email: string;
    link: string;
    expiresAt: string;
    message?: string;
  } | null>(null);

  async function copyLink(invitation: OwnerInvitation) {
    setBusy(invitation.id);
    setActionError(null);
    try {
      const result = await getOwnerInviteLink(invitation.id);
      setShown({ email: invitation.email, ...result });
    } catch (caught) {
      setActionError(
        caught instanceof Error
          ? caught.message
          : "No se pudo obtener el enlace.",
      );
    } finally {
      setBusy(null);
    }
  }

  async function resend(invitation: OwnerInvitation) {
    setBusy(invitation.id);
    setActionError(null);
    try {
      const result = await resendOwnerInvite(invitation.id);
      setShown({
        email: result.email,
        link: result.link,
        expiresAt: result.expiresAt,
        message: `Reenviamos la invitación a ${result.email} con un enlace nuevo. También podés copiarlo y mandárselo por otro medio.`,
      });
      reload();
    } catch (caught) {
      setActionError(
        caught instanceof Error
          ? caught.message
          : "No se pudo reenviar la invitación.",
      );
    } finally {
      setBusy(null);
    }
  }

  const columns: Column<OwnerInvitation>[] = [
    {
      id: "email",
      header: "Correo",
      cell: (invitation) => (
        <div className="min-w-0">
          <p className="max-w-64 truncate font-medium text-brand-ink">
            {invitation.email}
          </p>
          {invitation.invitedBy ? (
            <p className="max-w-64 truncate text-xs text-muted-foreground">
              Invitó {invitation.invitedBy}
            </p>
          ) : null}
        </div>
      ),
    },
    {
      id: "plan",
      header: "Plan",
      cell: (invitation) => (
        <div>
          <p className="font-medium text-brand-ink">{invitation.plan.name}</p>
          <p className="text-xs text-muted-foreground">
            {formatMoney(invitation.price, invitation.currency)}/mes
          </p>
        </div>
      ),
    },
    {
      id: "receipt",
      header: "Comprobante",
      cell: (invitation) => (
        <span className="font-mono text-sm">{invitation.paymentReference}</span>
      ),
    },
    {
      id: "status",
      header: "Estado",
      cell: (invitation) => (
        <Badge variant="outline" className={statusStyles[invitation.status]}>
          {invitationStatusLabels[invitation.status]}
        </Badge>
      ),
    },
    {
      id: "sent",
      header: "Enviada",
      cell: (invitation) => dateFormat.format(new Date(invitation.createdAt)),
    },
    {
      id: "actions",
      header: "Acciones",
      hideHeader: true,
      className: "text-right",
      cell: (invitation) =>
        invitation.status === "ACCEPTED" ? null : (
          <div className="flex justify-end gap-2">
            {invitation.status === "PENDING" ? (
              <Button
                variant="outline"
                className="h-9 rounded-full px-4"
                disabled={busy === invitation.id}
                onClick={() => copyLink(invitation)}
              >
                Copiar enlace
              </Button>
            ) : null}
            <Button
              variant="outline"
              className="h-9 rounded-full px-4"
              disabled={busy === invitation.id}
              onClick={() => resend(invitation)}
            >
              {busy === invitation.id ? "Un momento…" : "Reenviar"}
            </Button>
          </div>
        ),
    },
  ];

  return (
    <section className="space-y-6">
      <PageHeader
        title="Invitaciones"
        description="Dueños de tienda invitados, con el plan que pagaron y su comprobante de transferencia. Un enlace vence 24 horas después de enviarse."
        actions={<InviteOwnerDialog onInvited={reload} />}
      />
      <div className="space-y-4">
        <Toolbar>
          <FilterPills
            label="Estado"
            value={status}
            options={statusOptions}
            onChange={(value) => {
              setStatus(value);
              setPage(1);
            }}
          />
          <SearchField
            label="Buscar por correo o comprobante"
            value={search}
            onChange={setSearch}
          />
        </Toolbar>
        {error || actionError ? (
          <p role="alert" className="text-sm text-destructive">
            {error ?? actionError}
          </p>
        ) : null}
        <DataTable
          label="Invitaciones"
          columns={columns}
          rows={result?.items ?? null}
          rowKey={(invitation) => invitation.id}
          loading={loading && !error}
          empty="Todavía no hay invitaciones con este filtro."
        />
        {result ? (
          <Pagination
            page={page}
            pageSize={pageSize}
            total={result.total}
            noun={{ one: "invitación", many: "invitaciones" }}
            disabled={loading}
            onPage={setPage}
          />
        ) : null}
      </div>
      <InviteLinkDialog
        invite={shown}
        message={shown?.message}
        onClose={() => setShown(null)}
      />
    </section>
  );
}
