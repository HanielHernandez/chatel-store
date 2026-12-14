"use client";

import { create } from "zustand";
import { apiRequest } from "@/lib/api";
import type { Profile } from "@/lib/profile";

/** One stop of the store owner walkthrough. */
export type OwnerTourStep = {
  /** The dashboard page the step is shown on. */
  path: string;
  /**
   * `data-tour` values to point at, first visible one wins (the sidebar on a
   * computer, the menu button on a phone). Without one the step is centered.
   */
  targets?: string[];
  title: string;
  description: string;
  side?: "top" | "right" | "bottom" | "left";
};

export const ownerTourSteps: OwnerTourStep[] = [
  {
    path: "/dashboard",
    title: "¡Bienvenido a Chatel!",
    description:
      "Te mostramos en un minuto cómo armar tu tienda: editarla, agregar productos, importar tu catálogo y recibir pedidos. Podés cerrar la guía cuando quieras.",
  },
  {
    path: "/dashboard",
    targets: ["nav", "menu"],
    title: "Tu menú",
    description:
      "Desde este menú llegás a todo: tu tienda, productos, categorías, pedidos, estadísticas, imágenes y el uso de tu plan.",
    side: "right",
  },
  {
    path: "/dashboard",
    targets: ["bell"],
    title: "Notificaciones",
    description:
      "La campanita te avisa cuando termina de importarse tu catálogo o cuando cambia el estado de tu tienda.",
    side: "bottom",
  },
  {
    path: "/dashboard/store",
    targets: ["store-edit"],
    title: "Editá tu tienda",
    description:
      "Tocá «Editar» para cambiar el nombre, la descripción, la dirección, el horario, el WhatsApp y la ubicación en el mapa. Con «Vista previa» ves tu tienda como la ven tus clientes.",
    side: "bottom",
  },
  {
    path: "/dashboard/store",
    targets: ["store-images"],
    title: "Portada y logo",
    description:
      "Tocá el banner o el logo para subir tus propias imágenes. Una buena portada hace que tu tienda se vea profesional.",
    side: "bottom",
  },
  {
    path: "/dashboard/store",
    targets: ["store-status"],
    title: "Publicá tu tienda",
    description:
      "Tu tienda empieza como borrador y solo vos la ves. Cuando tenga al menos un producto activo con precio, publicala desde acá para que todos la encuentren.",
    side: "bottom",
  },
  {
    path: "/dashboard/products",
    targets: ["product-new"],
    title: "Agregá productos",
    description:
      "Creá un producto con fotos, precio, existencias y variantes como tallas, colores o sabores.",
    side: "bottom",
  },
  {
    path: "/dashboard/products",
    targets: ["product-import"],
    title: "Importá tu catálogo",
    description:
      "¿Ya tenés tus productos en Excel, en una foto o en un PDF? Subilo y Chatel los lee por vos. Revisás todo antes de guardarlo, así que nada se publica sin tu visto bueno.",
    side: "bottom",
  },
  {
    path: "/dashboard/products",
    targets: ["product-categories"],
    title: "Categorías",
    description:
      "Agrupá tus productos (por ejemplo: Blusas, Pantalones, Accesorios) y elegí en qué orden aparecen en tu tienda.",
    side: "bottom",
  },
  {
    path: "/dashboard/orders",
    targets: ["orders"],
    title: "Pedidos",
    description:
      "Acá llegan los pedidos de tus clientes. Pasalos de etapa, confirmá el precio final con el envío y escribile al cliente por WhatsApp. También te avisamos por correo.",
    side: "bottom",
  },
  {
    path: "/dashboard/stats",
    targets: ["stats"],
    title: "Estadísticas",
    description:
      "Mirá cuántas personas visitan tu tienda y cuántos pedidos recibís cada día.",
    side: "bottom",
  },
  {
    path: "/dashboard/usage",
    targets: ["usage"],
    title: "Uso de tu plan",
    description:
      "Revisá cuántos productos e importaciones te quedan y hasta cuándo está pagado tu plan.",
    side: "bottom",
  },
  {
    path: "/dashboard",
    targets: ["replay"],
    title: "¡Listo!",
    description:
      "Ya conocés lo principal. Si querés ver esta guía otra vez, tocá este botón cuando quieras.",
    side: "bottom",
  },
];

type OwnerTourState = {
  /** Goes up each time someone asks to (re)play the walkthrough. */
  requests: number;
  running: boolean;
  start: () => void;
  setRunning: (running: boolean) => void;
};

export const useOwnerTour = create<OwnerTourState>((set) => ({
  requests: 0,
  running: false,
  start: () => set((state) => ({ requests: state.requests + 1 })),
  setRunning: (running) => set({ running }),
}));

/** Saves that the owner finished or skipped the walkthrough, on any device. */
export function markOwnerTourSeen() {
  return apiRequest<Profile>("/api/me/owner-tour", { method: "POST" });
}
