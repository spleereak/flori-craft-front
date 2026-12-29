import dynamic from "next/dynamic";

import { CategoriesProducts } from "@/src/entities/products/api";

import { fetchData } from "../model/index.model";

const HomeClient = dynamic(
  () =>
    import("../components/HomeClient/ui").then(mod => ({
      default: mod.HomeClient,
    })),
  {
    loading: () => (
      <div className="desktop:gap-106 gap-50 desktop:pb-160 desktop:pt-28 pb-100 flex min-h-screen w-full flex-col pt-40">
        <div className="desktop:px-90 px-16">
          <div className="desktop:h-335 h-145 desktop:rounded-2xl w-full animate-pulse rounded-md bg-gray-200" />
        </div>
        <div className="flex flex-col items-center">
          <div className="h-10 w-32 animate-pulse rounded bg-gray-200" />
        </div>
      </div>
    ),
  }
);

async function fetchHeroData() {
  try {
    const url = `${process.env.NEXT_PUBLIC_STRAPI_URL}/feature?populate[firstTemplate][populate]=*&populate[secondTemplate][populate]=*`;
    const res = await fetch(url, { next: { revalidate: 60 } });
    if (!res.ok) return undefined;
    const feature = await res.json();
    const block = feature?.data;
    const { activeTemplate, firstTemplate, secondTemplate } = block;
    if (!firstTemplate || !secondTemplate) return undefined;
    return {
      activeTemplate,
      firstTemplate,
      secondTemplate,
    };
  } catch {
    return undefined;
  }
}

export default async function HomePage() {
  let categories: CategoriesProducts[] = [];
  try {
    categories = await fetchData();
  } catch {
    // Каталог с основного API недоступен — показываем страницу без товаров
  }

  const hero_data = await fetchHeroData();

  return <HomeClient catalog={categories} hero_data={hero_data} />;
}
