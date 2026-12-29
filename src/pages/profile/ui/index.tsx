"use client";

import { Loader2 } from "lucide-react";

import { useEffect, useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { useCartStore } from "@/src/entities/cart/model/cart.store";

export default function ProfilePage() {
  const router = useRouter();
  const { profile: user, isHydrated, logout } = useCartStore();
  const [leaving, setLeaving] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (isHydrated && !user) router.replace("/auth");
  }, [user, isHydrated, router]);

  const handleLogout = async () => {
    if (leaving) return;
    setLeaving(true);
    setFailed(false);
    try {
      await logout();
    } catch {
      setFailed(true);
      setLeaving(false);
    }
  };

  if (!isHydrated || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="text-brown h-48 w-48 animate-spin" />
      </div>
    );
  }

  return (
    <div className="desktop:px-90 gap-84 desktop:gap-104 flex min-h-screen w-full flex-col px-16 pb-80 pt-40">
      <div className="desktop:gap-20 desktop:mb-47 mb-25 flex flex-row items-center gap-10">
        <Link href="/" className="caption text-grey-for-text">
          Главная
        </Link>
        <p className="caption text-grey-for-text">{">"}</p>
        <p className="caption">Профиль</p>
      </div>
      <div className="desktop:p-45 max-w-792 desktop:gap-67 gap-23 bg-light-grey flex w-full flex-col place-self-center rounded-2xl p-16">
        <h3 className="h3">Профиль</h3>
        <div className="flex w-full flex-col gap-12">
          <div className="desktop:py-20 desktop:px-22 desktop:rounded-2xl w-full rounded-md bg-white p-16">
            <p className="text_p">{user.name}</p>
          </div>
          <div className="desktop:py-20 desktop:px-22 desktop:rounded-2xl w-full rounded-md bg-white p-16">
            <p className="text_p">{user.phone}</p>
          </div>
        </div>
        <button
          type="button"
          className="text_p text-brown underline disabled:opacity-60"
          disabled={leaving}
          onClick={handleLogout}
        >
          {leaving ? "Выходим…" : failed ? "Повторить выход" : "Выйти"}
        </button>
        {failed && (
          <p role="alert">Не удалось подтвердить выход. Попробуйте ещё раз.</p>
        )}
      </div>
    </div>
  );
}
