import { api } from "@/src/shared/api";

import { CartItem } from "../model/cart.types";

const cartBase = "cart";

export interface CartResponse {
  items: CartItem[];
}

export const cartApi = {
  getCart: () =>
    api.get<CartResponse>(`/${cartBase}/`, {
      cache: "no-store",
    }),

  addItem: (item: CartItem) => {
    return api.post<{ status: string }>(`/${cartBase}/item/`, item, {
      cache: "no-store",
    });
  },

  removeItem: (item: CartItem) =>
    api.delete<{ status: string }>(`/${cartBase}/item/`, item, {
      cache: "no-store",
    }),
};
