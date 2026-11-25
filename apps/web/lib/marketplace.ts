export const categories = [
  { name: "Moda", tone: "bg-brand-peach" },
  { name: "Belleza", tone: "bg-brand" },
  { name: "Hogar", tone: "bg-brand-ink" },
  { name: "Papelería", tone: "bg-brand-peach" },
  { name: "Alimentos", tone: "bg-brand" },
  { name: "Tecnología", tone: "bg-brand-ink" },
  { name: "Servicios", tone: "bg-brand-peach" },
] as const;

export const stores = [
  {
    name: "Anne & Mona",
    detail: "Moda · Altamira",
    fulfillment: "Retiro en tienda · 4.9",
    cover: "bg-brand",
  },
  {
    name: "Dulce Horneado",
    detail: "Repostería · Los Robles",
    fulfillment: "Coordina envío · 4.8",
    cover: "bg-brand-peach",
  },
  {
    name: "Casa Lino",
    detail: "Hogar · Bolonia",
    fulfillment: "Retiro en tienda · 4.7",
    cover: "bg-brand-ink",
  },
  {
    name: "Tinta y Papel",
    detail: "Papelería · Ciudad Sandino",
    fulfillment: "Retiro o envío · 4.8",
    cover: "bg-brand-line",
  },
] as const;

export const products = [
  {
    name: "Vestido lino",
    store: "Anne & Mona",
    price: "C$890",
    swatch: "bg-[#f6e2d2]",
  },
  {
    name: "Torta de zanahoria",
    store: "Dulce Horneado",
    price: "C$450",
    swatch: "bg-[#f3d2b0]",
  },
  {
    name: "Lámpara de barro",
    store: "Casa Lino",
    price: "C$620",
    swatch: "bg-[#d9e2dc]",
  },
  {
    name: "Set de libretas",
    store: "Tinta y Papel",
    price: "C$280",
    swatch: "bg-[#efe4c8]",
  },
  {
    name: "Aceite facial",
    store: "Brillo Local",
    price: "C$350",
    swatch: "bg-[#f7d6c4]",
  },
] as const;
