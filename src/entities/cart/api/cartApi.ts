import { api } from "@/src/shared/api";

import { CartItem } from "../model/cart.types";

const cartBase = "cart";

export interface CartResponse {
  items: CartItem[];
}

type WriteOptions = { signal: AbortSignal; beforeSend: () => Promise<void> };

export const cartApi = {
  getCart: (signal?: AbortSignal) =>
    api.get<CartResponse>(`/${cartBase}/`, {
      cache: "no-store",
      signal,
    }),

  addItem: (item: CartItem, options: WriteOptions) => {
    return api.post<{ status: string }>(`/${cartBase}/item/`, item, {
      ...options,
      cache: "no-store",
    });
  },

  removeItem: (item: CartItem, options: WriteOptions) =>
    api.delete<{ status: string }>(`/${cartBase}/item/`, item, {
      ...options,
      cache: "no-store",
    }),
};
