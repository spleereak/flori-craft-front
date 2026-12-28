import { strapiApi } from "@/src/shared/api";

export interface EditableCategory {
  id: string;
  name: string;
  description: string;
  position: number;
}

export interface SyncableCategory {
  id: string;
  name: string;
  description?: string;
}

interface EditableCategoriesResponse {
  data: EditableCategory[];
}

interface SyncCategoriesResponse {
  data: {
    totalReceived: number;
    processed: number;
    created: number;
    updated: number;
    skipped: number;
  };
}

export const categoryApi = {
  async getEditableCategories(): Promise<EditableCategory[]> {
    const response = await strapiApi.get<EditableCategoriesResponse>(
      "/categories/catalog",
      {
        revalidate: 60,
      }
    );

    return response?.data ?? [];
  },

  async syncCategories(
    categories: SyncableCategory[],
    secret: string
  ): Promise<SyncCategoriesResponse["data"]> {
    const response = await strapiApi.post<
      SyncCategoriesResponse,
      { categories: SyncableCategory[] }
    >(
      "/categories/sync",
      { categories },
      {
        headers: { "x-sync-secret": secret },
      }
    );

    if (!response) {
      throw new Error("Strapi categories sync failed");
    }

    return response.data;
  },
};
