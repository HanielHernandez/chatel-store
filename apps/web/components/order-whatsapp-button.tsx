import { MessageCircle } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import type { Order } from "@/lib/orders";
import { cn } from "@/lib/utils";
import { orderWhatsAppUrl } from "@/lib/whatsapp";

/**
 * Opens WhatsApp with the order already written to the store, so the buyer
 * can send it and the store sees it right away. Renders nothing when the
 * store has no WhatsApp number.
 */
export function OrderWhatsAppButton({
  order,
  label = "Enviar pedido por WhatsApp",
  className,
}: {
  order: Order;
  label?: string;
  className?: string;
}) {
  const href = orderWhatsAppUrl(order);
  if (!href) {
    return null;
  }
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={buttonVariants({
        size: "lg",
        className: cn(
          "h-11 rounded-full bg-[#107a4d] px-6 text-white hover:bg-[#0c5f3c] focus-visible:ring-[#107a4d]/40",
          className,
        ),
      })}
    >
      <MessageCircle aria-hidden data-icon="inline-start" />
      {label}
    </a>
  );
}
