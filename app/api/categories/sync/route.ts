import { NextResponse } from "next/server";

import { categoryApi } from "@/src/entities/category/api";
import { productsApi } from "@/src/entities/products/api";

const SYNC_SECRET_HEADER = "x-sync-secret";

export async function POST(request: Request) {
  const secret = process.env.CATEGORY_SYNC_SECRET?.trim();
  if (!secret || request.headers.get(SYNC_SECRET_HEADER) !== secret) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const specificationsResponse = await productsApi.getCategories();

    const categories = specificationsResponse.categories.map(category => ({
      id: category.id,
      name: category.name,
      description: category.description ?? "",
    }));

    const result = await categoryApi.syncCategories(categories, secret);

    return NextResponse.json({
      success: true,
      ...result,
    });
  } catch {
    const message = "Categories sync failed";

    return NextResponse.json({ error: message }, { status: 500 });
  }
}
