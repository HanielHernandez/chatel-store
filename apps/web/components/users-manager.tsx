"use client";

import { Ban, CircleCheck, MoreVertical, UserCog } from "lucide-react";
import Image from "next/image";
import { useCallback, useEffect, useState } from "react";
import {
  type Column,
  DataTable,
  Pagination,
} from "@/components/dashboard/data-table";
import {
  allValue,
  FilterPills,
  FilterSelect,
  SearchField,
  Toolbar,
} from "@/components/dashboard/filters";
import { PageHeader } from "@/components/dashboard/page-header";
import {
  useDebounced,
  usePagedList,
} from "@/components/dashboard/use-paged-list";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { avatarUrl } from "@/lib/avatar";
import { useSessionStore } from "@/lib/session";
import {
  listUsers,
  setUserBlocked,
  setUserRole,
  type UserRecord,
  type UserRole,
  userRoleLabels,
} from "@/lib/users";
import { cn } from "@/lib/utils";

const pageSize = 20;

type RoleFilter = UserRole | typeof allValue;

const roleOptions: { value: RoleFilter; label: string }[] = [
  { value: allValue, label: "Todos" },
  { value: "CUSTOMER", label: "Clientes" },
  { value: "BUSINESS_OWNER", label: "Dueños" },
  { value: "ADMIN", label: "Admins" },
  { value: "SUPER_ADMIN", label: "Superadmins" },
];

/** The roles a super admin can give. Nobody can create a super admin. */
const assignableRoles: UserRole[] = ["CUSTOMER", "BUSINESS_OWNER", "ADMIN"];

const dateFormat = new Intl.DateTimeFormat("es-NI", { dateStyle: "medium" });

type Change = { user: UserRecord; kind: "role" | "block" };

/** Every account, for super admins: find one, change its role, block it. */
export function UsersManager() {
  const ownId = useSessionStore((state) => state.user?.id);
  const [role, setRole] = useState<RoleFilter>(allValue);
  const [search, setSearch] = useState("");
  const query = useDebounced(search.trim());
  const [page, setPage] = useState(1);
  const [change, setChange] = useState<Change | null>(null);
  const [newRole, setNewRole] = useState<UserRole>("CUSTOMER");
  const [pending, setPending] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // A new search starts from the first page.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the query changes.
  useEffect(() => {
    setPage(1);
  }, [query]);

  const load = useCallback(
    (nextPage: number) =>
      listUsers({
        page: nextPage,
        pageSize,
        role: role === allValue ? undefined : role,
        q: query || undefined,
      }),
    [role, query],
  );
  const { result, loading, error, reload } = usePagedList(
    load,
    page,
    "No se pudieron cargar los usuarios.",
  );

  function open(next: Change) {
    setActionError(null);
    setNewRole(next.user.role ?? "CUSTOMER");
    setChange(next);
  }

  async function apply() {
    if (!change) {
      return;
    }
    setPending(true);
    setActionError(null);
    try {
      if (change.kind === "role") {
        await setUserRole(change.user.id, newRole);
      } else {
        await setUserBlocked(change.user.id, !change.user.banned);
      }
      setChange(null);
      reload();
    } catch (caught) {
      setActionError(
        caught instanceof Error
          ? caught.message
          : "No se pudo completar la acción.",
      );
    } finally {
      setPending(false);
    }
  }

  const columns: Column<UserRecord>[] = [
    {
      id: "user",
      header: "Usuario",
      cell: (user) => (
        <div className="flex items-center gap-3">
          <Image
            src={avatarUrl(user.name)}
            alt=""
            width={36}
            height={36}
            className="size-9 rounded-full"
          />
          <div className="min-w-0">
            <p className="max-w-56 truncate font-medium text-brand-ink">
              {user.name}
              {user.id === ownId ? " (vos)" : ""}
            </p>
            <p className="max-w-56 truncate text-xs text-muted-foreground">
              {user.email}
            </p>
          </div>
        </div>
      ),
    },
    {
      id: "role",
      header: "Rol",
      cell: (user) => (
        <Badge variant="outline">
          {user.role ? userRoleLabels[user.role] : "Sin rol"}
        </Badge>
      ),
    },
    {
      id: "stores",
      header: "Tiendas",
      className: "max-w-56 whitespace-normal",
      cell: (user) => user.stores.map((store) => store.name).join(", ") || "—",
    },
    { id: "phone", header: "Teléfono", cell: (user) => user.phone ?? "—" },
    {
      id: "status",
      header: "Estado",
      cell: (user) => (
        <Badge
          variant="outline"
          className={
            user.banned
              ? "border-red-200 bg-red-50 text-red-800"
              : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }
        >
          {user.banned ? "Bloqueado" : "Activo"}
        </Badge>
      ),
    },
    {
      id: "created",
      header: "Registro",
      cell: (user) => dateFormat.format(new Date(user.createdAt)),
    },
    {
      id: "actions",
      header: "Acciones",
      hideHeader: true,
      className: "w-14 text-right",
      // Super admin accounts, your own included, are not changed here.
      cell: (user) =>
        user.id === ownId || user.role === "SUPER_ADMIN" ? null : (
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label={`Opciones de ${user.name}`}
              className={cn(
                buttonVariants({ variant: "ghost", size: "icon" }),
                "rounded-full",
              )}
            >
              <MoreVertical aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem onClick={() => open({ user, kind: "role" })}>
                <UserCog />
                Cambiar rol
              </DropdownMenuItem>
              <DropdownMenuItem
                variant={user.banned ? "default" : "destructive"}
                onClick={() => open({ user, kind: "block" })}
              >
                {user.banned ? <CircleCheck /> : <Ban />}
                {user.banned ? "Desbloquear" : "Bloquear"}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ),
    },
  ];

  const title = !change
    ? ""
    : change.kind === "role"
      ? "Cambiar rol"
      : change.user.banned
        ? "¿Desbloquear esta cuenta?"
        : "¿Bloquear esta cuenta?";
  const description = !change
    ? ""
    : change.kind === "role"
      ? `Elegí el rol de ${change.user.name}.${change.user.stores.length > 0 ? " Si deja de ser dueño, ya no podrá administrar su tienda desde el panel." : ""}`
      : change.user.banned
        ? `${change.user.name} podrá volver a ingresar.`
        : `${change.user.name} se desconecta y no podrá ingresar hasta que desbloquees la cuenta.`;

  return (
    <section className="space-y-6">
      <PageHeader
        title="Usuarios"
        description="Las cuentas de clientes, dueños de tienda y administradores."
      />
      <div className="space-y-4">
        <Toolbar>
          <FilterPills
            label="Rol"
            value={role}
            options={roleOptions}
            onChange={(value) => {
              setRole(value);
              setPage(1);
            }}
          />
          <SearchField
            label="Buscar por nombre o correo"
            value={search}
            onChange={setSearch}
          />
        </Toolbar>
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <DataTable
          label="Usuarios"
          columns={columns}
          rows={result?.items ?? null}
          rowKey={(user) => user.id}
          loading={loading && !error}
          empty="Ningún usuario coincide con este filtro."
        />
        {result ? (
          <Pagination
            page={page}
            pageSize={pageSize}
            total={result.total}
            noun={{ one: "usuario", many: "usuarios" }}
            disabled={loading}
            onPage={setPage}
          />
        ) : null}
      </div>

      <Dialog
        open={change !== null}
        onOpenChange={(next) => {
          if (!next && !pending) {
            setChange(null);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          {change?.kind === "role" ? (
            <FilterSelect
              label="Rol"
              value={newRole}
              options={assignableRoles.map((value) => ({
                value,
                label: userRoleLabels[value],
              }))}
              onChange={(value) => setNewRole(value as UserRole)}
              className="sm:w-full"
            />
          ) : null}
          {actionError ? (
            <p role="alert" className="text-sm text-destructive">
              {actionError}
            </p>
          ) : null}
          <div className="mt-4 flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              className="rounded-full"
              disabled={pending}
              onClick={() => setChange(null)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant={
                change?.kind === "block" && !change.user.banned
                  ? "destructive"
                  : "default"
              }
              className="rounded-full"
              disabled={pending}
              onClick={() => void apply()}
            >
              {pending ? "Guardando…" : "Confirmar"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
