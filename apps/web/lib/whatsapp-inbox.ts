import { apiRequest } from "@/lib/api";
import type { OrderStatus } from "@/lib/orders";
import type { ProductCurrency } from "@/lib/products";

/** The store's WhatsApp number and its sales assistant. */
export type WhatsAppChannel = {
  connected: boolean;
  phoneNumberId: string | null;
  displayPhone: string | null;
  botEnabled: boolean;
  instructions: string | null;
  /** The server can receive messages. */
  webhookReady: boolean;
  /** The server can send messages. */
  sendingReady: boolean;
  /** The server can run the assistant. */
  assistantReady: boolean;
};

export type WhatsAppMessage = {
  id: number;
  author: "customer" | "bot" | "owner" | "system";
  kind: string;
  body: string | null;
  status: "received" | "sent" | "failed";
  createdAt: string;
};

export type ConversationMode = "bot" | "human";

export type WhatsAppConversation = {
  id: string;
  waId: string;
  customerName: string | null;
  mode: ConversationMode;
  handoffReason: string | null;
  /** Less than 24 h since the customer wrote: free replies are allowed. */
  windowOpen: boolean;
  lastCustomerMessageAt: string | null;
  lastMessageAt: string;
  lastMessage: WhatsAppMessage | null;
  unread: number;
};

export type WhatsAppConversationDetail = WhatsAppConversation & {
  messages: WhatsAppMessage[];
  orders: {
    id: string;
    number: string;
    status: OrderStatus;
    total: number;
    currency: ProductCurrency;
    createdAt: string;
  }[];
};

type Page<T> = { items: T[]; page: number; pageSize: number; total: number };

const store = (storeId: string) =>
  `/api/whatsapp/stores/${encodeURIComponent(storeId)}`;
const conversation = (id: string) =>
  `/api/whatsapp/conversations/${encodeURIComponent(id)}`;

export function getWhatsAppChannel(storeId: string) {
  return apiRequest<WhatsAppChannel>(`${store(storeId)}/channel`);
}

export function updateWhatsAppChannel(
  storeId: string,
  input: {
    phoneNumberId?: string;
    botEnabled?: boolean;
    instructions?: string | null;
  },
) {
  return apiRequest<WhatsAppChannel>(`${store(storeId)}/channel`, {
    method: "PUT",
    body: JSON.stringify(input),
  });
}

export function listWhatsAppConversations(storeId: string, page = 1) {
  return apiRequest<Page<WhatsAppConversation>>(
    `${store(storeId)}/conversations?page=${page}&pageSize=50`,
  );
}

export function getWhatsAppConversation(id: string) {
  return apiRequest<WhatsAppConversationDetail>(conversation(id));
}

export function sendWhatsAppReply(id: string, text: string) {
  return apiRequest<WhatsAppMessage>(`${conversation(id)}/messages`, {
    method: "POST",
    body: JSON.stringify({ text }),
  });
}

export function setWhatsAppConversationMode(
  id: string,
  mode: ConversationMode,
) {
  return apiRequest<WhatsAppConversation>(conversation(id), {
    method: "PATCH",
    body: JSON.stringify({ mode }),
  });
}

/** "+505 8888 1234" for a Nicaraguan number, else "+<digits>". */
export function formatWaId(waId: string): string {
  if (waId.startsWith("505") && waId.length === 11) {
    return `+505 ${waId.slice(3, 7)} ${waId.slice(7)}`;
  }
  return `+${waId}`;
}
