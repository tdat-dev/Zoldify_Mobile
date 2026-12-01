import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';

import http from '@/lib/api/client';
import type { ApiResponse, CreateProductDto, Paginated, Product } from '@/api';

/** Bộ lọc danh sách sản phẩm — khớp query param backend nhận. */
export interface ProductFilters {
  q?: string;
  category_id?: number;
  seller_id?: number;
  price_min?: number;
  price_max?: number;
  condition?: string;
  sort?: string;
  /** Chỉ bật khi người bán xem chính hàng của mình; luồng mua luôn ẩn món hết kho/đã bán. */
  includeSold?: boolean;
}

export function isProductAvailable(p: Pick<Product, 'stock' | 'status'>): boolean {
  if ((p.stock ?? 0) <= 0) return false;
  return !p.status || p.status === 'active';
}

/**
 * Query-key factory: đi từ chung -> riêng, luôn là mảng.
 *
 * Nhờ phân tầng này mà `invalidateQueries` trúng đúng mức cần:
 *   productKeys.all            -> mọi thứ về sản phẩm
 *   productKeys.lists()        -> mọi danh sách (mọi bộ lọc/trang)
 *   productKeys.detail(id)     -> đúng một sản phẩm
 */
export const productKeys = {
  all: ['products'] as const,
  lists: () => [...productKeys.all, 'list'] as const,
  list: (page: number, limit: number, filters?: ProductFilters) =>
    [...productKeys.lists(), { page, limit, ...filters }] as const,
  details: () => [...productKeys.all, 'detail'] as const,
  detail: (id: number) => [...productKeys.details(), id] as const,
};

async function fetchProducts(page: number, limit: number, filters?: ProductFilters) {
  const { includeSold, ...queryParams } = filters ?? {};
  const res = await http.get<ApiResponse<Paginated<Product>>>('/products', {
    params: { current: page, pageSize: limit, ...queryParams },
  });
  const data = res.data.data;
  if (includeSold || !data?.result) return data;
  return { ...data, result: data.result.filter(isProductAvailable) };
}

async function fetchProduct(id: number) {
  const res = await http.get<ApiResponse<Product>>(`/products/${id}`);
  return res.data.data;
}

/** Danh sách sản phẩm có phân trang + lọc. Trả thẳng { result, meta }. */
export function useProducts(page = 1, limit = 20, filters?: ProductFilters, enabled = true) {
  return useQuery({
    queryKey: productKeys.list(page, limit, filters),
    queryFn: () => fetchProducts(page, limit, filters),
    enabled,
  });
}

/**
 * Feed "Dạo chợ": danh sách cuộn vô hạn. Đọc `meta.current/pages` để biết còn
 * trang. Mỗi trang là { result, meta }; component tự phẳng `pages`.
 */
export function useInfiniteProducts(limit = 10, filters?: ProductFilters) {
  return useInfiniteQuery({
    queryKey: [...productKeys.lists(), 'infinite', { limit, ...filters }] as const,
    queryFn: ({ pageParam }) => fetchProducts(pageParam, limit, filters),
    initialPageParam: 1,
    getNextPageParam: (last) =>
      last.meta.current < last.meta.pages ? last.meta.current + 1 : undefined,
  });
}

/** Chi tiết một sản phẩm. */
export function useProduct(id: number) {
  return useQuery({
    queryKey: productKeys.detail(id),
    queryFn: () => fetchProduct(id),
    enabled: Number.isFinite(id),
  });
}

/** Đăng bán: tạo sản phẩm mới (cần đăng nhập). Làm mới feed sau khi tạo. */
export function useCreateProduct() {
  const qc = useQueryClient();
  return useMutation({
    meta: { handlesError: true },
    mutationFn: async (dto: CreateProductDto) => {
      const res = await http.post<ApiResponse<Product>>('/products', dto);
      return res.data.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: productKeys.lists() }),
  });
}

/**
 * Tìm kiếm: theo từ khoá `q` (>= 2 ký tự) VÀ/HOẶC theo tầm tiền. Chạy khi có
 * ít nhất một trong hai — để mở "/search?price_max=100000" (không từ khoá) vẫn
 * ra kết quả, đúng như bộ lọc giá bên web.
 */
export function useProductSearch(input: {
  q?: string;
  price_min?: number;
  price_max?: number;
  condition?: string;
  sort?: string;
}) {
  const q = (input.q ?? '').trim();
  const hasPrice = input.price_min != null || input.price_max != null;
  // Chạy khi có từ khoá HOẶC bất kỳ bộ lọc nào (giá/tình trạng) — sort không tự
  // kích hoạt vì sắp xếp một tập rỗng vẫn là rỗng.
  const active = q.length >= 2 || hasPrice || input.condition != null;

  const filters: ProductFilters = {
    ...(q.length >= 2 ? { q } : {}),
    ...(input.price_min != null ? { price_min: input.price_min } : {}),
    ...(input.price_max != null ? { price_max: input.price_max } : {}),
    ...(input.condition ? { condition: input.condition } : {}),
    ...(input.sort ? { sort: input.sort } : {}),
  };

  return useQuery({
    queryKey: productKeys.list(1, 20, filters),
    queryFn: () => fetchProducts(1, 20, filters),
    enabled: active,
  });
}

/**
 * Người bán sửa món của mình: PATCH /products/:id (ownership kiểm ở backend).
 * KHÔNG gửi `stock` qua đây: PATCH ghi đè cả cột, bán lúc đang sửa là kho sai.
 * Đổi số lượng đi riêng qua useUpdateProductStock.
 */
export type ProductUpdateInput = Partial<Omit<CreateProductDto, 'stock'>>;

export function useUpdateProduct(id: number) {
  const qc = useQueryClient();
  return useMutation({
    meta: { handlesError: true },
    mutationFn: async (input: ProductUpdateInput) => {
      const res = await http.patch<ApiResponse<Product>>(`/products/${id}`, input);
      return res.data.data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: productKeys.detail(id) });
      qc.invalidateQueries({ queryKey: productKeys.lists() });
    },
  });
}

/** Đặt lại tồn kho: PATCH /products/:id/stock { stock } (chỉ chạm cột stock). */
export function useUpdateProductStock(id: number) {
  const qc = useQueryClient();
  return useMutation({
    meta: { handlesError: true },
    mutationFn: async (stock: number) => {
      await http.patch(`/products/${id}/stock`, { stock });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: productKeys.detail(id) });
      qc.invalidateQueries({ queryKey: productKeys.lists() });
    },
  });
}

/** Xoá món (backend xoá mềm). */
export function useDeleteProduct() {
  const qc = useQueryClient();
  return useMutation({
    meta: { handlesError: true },
    mutationFn: async (id: number) => {
      await http.delete(`/products/${id}`);
      return id;
    },
    onSuccess: (id) => {
      qc.removeQueries({ queryKey: productKeys.detail(id) });
      qc.invalidateQueries({ queryKey: productKeys.lists() });
    },
  });
}
