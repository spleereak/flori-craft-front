"use client";

import React from "react";

import { useCartStore } from "@/src/entities/cart/model/cart.store";
import { useCartHydration } from "@/src/shared/hooks/use-cart-hydration";

export default function ClientLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  useCartHydration();

  const revision = useCartStore(state => state.revision);
  const unavailable = useCartStore(state => state.unavailable);
  const retry = useCartStore(state => state.hydrate);
  if (unavailable)
    return (
      <div role="alert" className="p-40 text-center">
        Не удалось проверить сеанс.{" "}
        <button className="underline" onClick={() => void retry()}>
          Попробовать ещё раз
        </button>
      </div>
    );
  return <React.Fragment key={revision}>{children}</React.Fragment>;
}
