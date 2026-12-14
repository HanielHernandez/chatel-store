"use client";

import { create } from "zustand";
import type { TourStep } from "@/components/guided-tour";
import { apiRequest } from "@/lib/api";
import type { Profile } from "@/lib/profile";
import { myOrdersPath } from "@/lib/roles";

/** Where the buyer walkthrough opens by itself the first time. */
export const customerTourHome = "/";

export const customerTourSteps: TourStep[] = [
  {
    path: customerTourHome,
    title: "¡Bienvenido a Chatel!",
    description:
      "Te mostramos en un minuto cómo encontrar productos, hacer tu pedido y seguirlo hasta que esté listo. Podés cerrar la guía cuando quieras.",
  },
  {
    path: customerTourHome,
    targets: ["search"],
    title: "Buscá lo que necesitás",
    description:
      "Escribí el nombre de un producto, una tienda o una categoría y te mostramos lo que hay en las tiendas de Chatel.",
    side: "bottom",
  },
  {
    path: customerTourHome,
    targets: ["stores"],
    title: "Tiendas",
    description:
      "Mirá todas las tiendas, filtralas por ciudad o por tipo, o encontrá las que están cerca de vos.",
    side: "bottom",
  },
  {
    path: customerTourHome,
    targets: ["cart"],
    title: "Tu carrito",
    description:
      "Agregá productos desde cualquier tienda. Cuando estés listo, enviá el pedido desde el carrito: elegís si lo retirás o te lo envían, y cómo vas a pagar.",
    side: "bottom",
  },
  {
    path: customerTourHome,
    targets: ["bell"],
    title: "Notificaciones",
    description:
      "La campanita te avisa cuando la tienda acepta tu pedido, confirma el total con el envío, lo tiene listo o no puede atenderlo.",
    side: "bottom",
  },
  {
    path: myOrdersPath,
    targets: ["my-orders"],
    title: "Mis pedidos",
    description:
      "Acá ves todos tus pedidos y en qué etapa va cada uno. Mientras un pedido siga pendiente, podés cancelarlo.",
    side: "bottom",
  },
  {
    path: myOrdersPath,
    targets: ["account"],
    title: "¡Listo!",
    description:
      "Desde tu cuenta llegás a tus pedidos, tu perfil y tu carrito. Si querés ver esta guía otra vez, la encontrás en este menú.",
    side: "bottom",
  },
];

type CustomerTourState = {
  /** Goes up each time someone asks to (re)play the walkthrough. */
  requests: number;
  running: boolean;
  start: () => void;
  setRunning: (running: boolean) => void;
};

export const useCustomerTour = create<CustomerTourState>((set) => ({
  requests: 0,
  running: false,
  start: () => set((state) => ({ requests: state.requests + 1 })),
  setRunning: (running) => set({ running }),
}));

/** Saves that the buyer finished or skipped the walkthrough, on any device. */
export function markCustomerTourSeen() {
  return apiRequest<Profile>("/api/me/customer-tour", { method: "POST" });
}
