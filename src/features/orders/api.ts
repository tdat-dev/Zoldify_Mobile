import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import http from '@/lib/api/client';
import type { ApiResponse, CreateOrderDto, Order, Paginated, Payment } from '@/api';
import { useAuthStore } from '@/features/auth/store';
import { cartKeys } from '@/features/cart/api';

/** Phí ship theo TỪNG người bán cho một địa chỉ nhận (GHN tách vận đơn). */
export interface ShippingQuoteItem {
  seller_id: number;
  seller_name: string;
  fee: number;
  has_pickup: boolean;
  error?: string;
}
export interface ShippingQuote {
  /**
   * false khi có người bán GHN không tính được phí (phần đó fee = 0 kèm error).
   * Số 0 lúc đó là "chưa biết", KHÔNG phải miễn phí. Backend cũ không có trường
   * này, nên nơi dùng vẫn phải xét thêm `items[].error`.
   */
  ok?: boolean;
  total: number;
  items: ShippingQuoteItem[];
}

/** Vận đơn GHN của một người bán trong đơn (GET /orders/:id đính kèm). */
export interface OrderShipment {
  id: number;
  status: 'created' | 'failed' | 'delivered' | 'received';
  tracking_code: string | null;
  /** Lý do GHN từ chối, khi status = failed. */
  error: string | null;
  seller?: { id: number; full_name?: string };
}

/** Chi tiết đơn kèm vận đơn (schema OpenAPI chưa khai trường này). */
export type OrderDetail = Order & { shipments?: OrderShipment[] };

/** Số dư ví Zoldify (GET /payments/wallet/balance). */
export interface WalletBalance {
  balance: number;
  pending_withdrawal: number;
}
export const walletKeys = {
  all: ['wallet'] as const,
  balance: ['wallet', 'balance'] as const,
};

/**
 * Số dư ví của tôi. Checkout cần nó để báo thiếu tiền TRƯỚC khi tạo đơn: trước
 * đây đơn được tạo rồi bước trừ ví mới hỏng, để lại một đơn treo giữ kho.
 */
export function useWalletBalance() {
  const signedIn = useAuthStore((s) => s.status === 'signedIn');
  return useQuery({
    queryKey: walletKeys.balance,
    queryFn: async () => {
      const res = await http.get<ApiResponse<WalletBalance>>('/payments/wallet/balance');
      return { ...res.data.data, balance: Number(res.data.data?.balance ?? 0) };
    },
    enabled: signedIn,
    staleTime: 15_000,
  });
}

export const orderKeys = {
  all: ['orders'] as const,
  list: (status?: string) => [...orderKeys.all, 'list', status ?? 'all'] as const,
  detail: (id: number) => [...orderKeys.all, 'detail', id] as const,
};

/** Danh sách đơn của tôi, lọc theo trạng thái (rỗng = tất cả). Cần đăng nhập. */
export function useOrders(status?: string) {
  const signedIn = useAuthStore((s) => s.status === 'signedIn');
  return useQuery({
    queryKey: orderKeys.list(status),
    queryFn: async () => {
      const res = await http.get<ApiResponse<Paginated<Order>>>('/orders', {
        params: { currentPage: 1, limit: 50, status },
      });
      return res.data.data.result ?? [];
    },
    enabled: signedIn,
  });
}

/** Chi tiết một đơn. */
export function useOrder(id: number) {
  return useQuery({
    queryKey: orderKeys.detail(id),
    queryFn: async () => {
      const res = await http.get<ApiResponse<OrderDetail>>(`/orders/${id}`);
      return res.data.data;
    },
    enabled: Number.isFinite(id),
  });
}

/** Báo giá phí ship theo địa chỉ nhận (GHN) — server tính từ pickup người bán. */
export function useShippingQuote() {
  return useMutation({
    meta: { handlesError: true },
    mutationFn: async (input: {
      to_district_id: number;
      to_ward_code: string;
      cart_item_ids?: number[];
    }) => {
      const res = await http.post<ApiResponse<ShippingQuote>>('/orders/shipping-quote', input);
      return res.data.data;
    },
  });
}

/** Tạo đơn (thật). Làm mới giỏ + danh sách đơn sau khi đặt. */
export function useCreateOrder() {
  const qc = useQueryClient();
  return useMutation({
    meta: { handlesError: true },
    // `idempotencyKey`: một khoá cho mọi lần gửi lại của cùng một lần đặt. Mất
    // phản hồi sau khi server đã tạo đơn rồi bấm lại thì nhận về đúng đơn cũ.
    mutationFn: async ({ dto, idempotencyKey }: { dto: CreateOrderDto; idempotencyKey?: string }) => {
      const res = await http.post<ApiResponse<Order>>('/orders', dto, {
        headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
      });
      return res.data.data;
    },
    // Cả khi lỗi: đặt hỏng thường vì hết hàng/đổi giá, giỏ phải lấy lại cho đúng.
    onSettled: () => {
      qc.invalidateQueries({ queryKey: cartKeys.all });
      qc.invalidateQueries({ queryKey: orderKeys.all });
    },
  });
}

/**
 * Trả một đơn bằng ví Zoldify (POST /payments). Tạo đơn với payment_method
 * 'wallet' KHÔNG trừ tiền: chỉ bước này mới trừ ví, tách ký quỹ và chuyển đơn
 * sang "Đã xác nhận". Thiếu số dư hay đơn vừa đổi trạng thái (409) thì đơn vẫn
 * còn nhưng chưa trả, người mua trả lại ở màn chi tiết đơn.
 */
export function usePayOrderWithWallet() {
  const qc = useQueryClient();
  return useMutation({
    meta: { handlesError: true },
    mutationFn: async (orderId: number) => {
      const res = await http.post<ApiResponse<Payment>>('/payments', {
        order_id: orderId,
        payment_method: 'wallet',
      });
      return res.data.data;
    },
    // Trả được hay không thì trạng thái đơn trên server cũng có thể đã đổi,
    // và số dư ví cũng vậy.
    onSettled: () => {
      qc.invalidateQueries({ queryKey: orderKeys.all });
      qc.invalidateQueries({ queryKey: walletKeys.all });
    },
  });
}

/* ── Thanh toán PayOS (thẻ / QR chuyển khoản) ─────────────────────────────── */

/**
 * Link PayOS của một đơn — POST /payos/create-link, đúng endpoint web gọi khi
 * chọn "Thẻ hoặc QR" (`Zoldify_Frontend/src/app/checkout/page.tsx`).
 * `checkoutUrl` là trang pay.payos.vn có mã VietQR + số tài khoản để chuyển.
 */
export interface OrderPayosLink {
  checkoutUrl: string;
  qrCode?: string;
  paymentLinkId?: string;
  orderCode?: number;
  amount?: number;
  expiresAt?: number;
}

/** Trạng thái thanh toán PayOS của đơn (GET /payos/order/:id). */
export interface PayosOrderStatus {
  orderId: number;
  is_paid: boolean;
  paid_at?: string | null;
  status?: string;
  paymentStatus?: 'pending' | 'success' | 'failed';
  /** Mã link PayOS đang treo cho đơn; null khi chưa từng tạo link. */
  payos_order_code?: string | null;
}

/** Link đã lưu + trạng thái SỐNG lấy từ PayOS (GET /payos/status/:code). */
export interface PayosLinkStatus {
  paymentStatus?: 'pending' | 'success' | 'failed';
  paid_at?: string | null;
  /** PENDING | PAID | CANCELLED | EXPIRED (PayOS); null khi PayOS không trả lời. */
  payosStatus?: string | null;
  orderCode?: string;
  orderId?: number | null;
  amount?: number;
  qrCode?: string | null;
  checkoutUrl?: string | null;
  expiresAt?: number | null;
}

export async function createOrderPayosLink(orderId: number): Promise<OrderPayosLink> {
  const res = await http.post<ApiResponse<OrderPayosLink>>('/payos/create-link', {
    type: 'order',
    order_id: orderId,
  });
  const link = res.data.data;
  if (!link?.checkoutUrl) throw new Error('Không lấy được link thanh toán PayOS.');
  return link;
}

export async function fetchPayosOrderStatus(orderId: number): Promise<PayosOrderStatus> {
  const res = await http.get<ApiResponse<PayosOrderStatus>>(`/payos/order/${orderId}`);
  return res.data.data;
}

export async function fetchPayosLinkStatus(payosOrderCode: string): Promise<PayosLinkStatus> {
  const res = await http.get<ApiResponse<PayosLinkStatus>>(`/payos/status/${payosOrderCode}`);
  return res.data.data;
}

/**
 * Hỏi thẳng PayOS xem đơn đã trả chưa rồi ghi nhận (GET /payos/refresh/:id) —
 * dùng chung đường với webhook nên không sợ cộng tiền hai lần. Webhook có thể
 * tới chậm vài giây; không có bước này thì người vừa chuyển khoản xong vẫn thấy
 * "Chưa trả" và tưởng mất tiền.
 */
export function useSyncPayosOrder() {
  const qc = useQueryClient();
  return useMutation({
    // Chạy tự động mỗi lần mở màn: đơn chưa từng tạo link sẽ 404, mạng chập
    // chờn cũng có — không đáng báo cho người dùng.
    meta: { handlesError: true },
    mutationFn: async (orderId: number) => {
      const res = await http.get<ApiResponse<{ is_paid?: boolean }>>(`/payos/refresh/${orderId}`);
      return res.data.data;
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: orderKeys.all });
      qc.invalidateQueries({ queryKey: walletKeys.all });
    },
  });
}

/**
 * Người mua đổi cách trả của đơn còn chờ xác nhận và chưa trả
 * (PATCH /orders/:id/payment-method, cùng luật với web).
 */
export function useChangePaymentMethod() {
  const qc = useQueryClient();
  return useMutation({
    meta: { handlesError: true },
    mutationFn: async ({ orderId, method }: { orderId: number; method: 'cod' | 'wallet' }) => {
      const res = await http.patch<ApiResponse<Order>>(`/orders/${orderId}/payment-method`, {
        payment_method: method,
      });
      return res.data.data;
    },
    // Lỗi (vd người bán vừa xác nhận) thì đơn trên server cũng đã khác: tải lại.
    onSettled: () => qc.invalidateQueries({ queryKey: orderKeys.all }),
  });
}

/** Người mua huỷ đơn (khi còn cho phép). */
export function useCancelOrder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      const res = await http.patch<ApiResponse<Order>>(`/orders/${id}/cancel`);
      return res.data.data;
    },
    // Cả khi lỗi (vd 409: người bán vừa đổi trạng thái) để màn hiện đúng trạng thái mới.
    // Huỷ đơn đã trả thì tiền về ví: làm mới số dư luôn.
    onSettled: () => {
      qc.invalidateQueries({ queryKey: orderKeys.all });
      qc.invalidateQueries({ queryKey: walletKeys.all });
    },
  });
}

/** Người mua xác nhận đã nhận hàng của MỘT người bán trong đơn (giải ngân). */
export function useConfirmReceived() {
  const qc = useQueryClient();
  return useMutation({
    // Màn chi tiết đơn gọi cho nhiều người bán một lượt và gộp lỗi thành một thông báo.
    meta: { handlesError: true },
    mutationFn: async (input: { orderId: number; sellerId: number }) => {
      await http.patch<ApiResponse<unknown>>(
        `/orders/${input.orderId}/shipments/${input.sellerId}/received`,
      );
      return input;
    },
    onSettled: () => qc.invalidateQueries({ queryKey: orderKeys.all }),
  });
}

/* ── Phía NGƯỜI BÁN (màn Đơn bán, lỗi H-02 test E2E) ─────────────────────── */

export const saleKeys = {
  all: ['sales'] as const,
  list: () => [...saleKeys.all, 'list'] as const,
};

/** Đơn có hàng của tôi (GET /orders?as=seller). Cần đăng nhập. */
export function useSellerOrders() {
  const signedIn = useAuthStore((s) => s.status === 'signedIn');
  return useQuery({
    queryKey: saleKeys.list(),
    queryFn: async () => {
      const res = await http.get<ApiResponse<Paginated<Order>>>('/orders', {
        params: { currentPage: 1, limit: 50, as: 'seller' },
      });
      return res.data.data.result ?? [];
    },
    enabled: signedIn,
  });
}

/** Làm mới cả danh sách đơn bán lẫn chi tiết đơn sau mỗi thao tác của người bán. */
function useInvalidateSale() {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: saleKeys.all });
    qc.invalidateQueries({ queryKey: orderKeys.all });
  };
}

/** Người bán xác nhận đơn COD. Server tạo vận đơn GHN ngay lúc này. */
export function useConfirmSale() {
  const done = useInvalidateSale();
  return useMutation({
    mutationFn: async (id: number) => {
      await http.patch<ApiResponse<Order>>(`/orders/${id}/status`, { status: 'confirmed' });
      return id;
    },
    onSuccess: done,
  });
}

/**
 * Người bán chuyển đơn đã xác nhận sang "Đang chuẩn bị" (status: 'processing').
 * Đơn trả trước (Ví Zoldify / PayOS) vào thẳng 'confirmed' khi thanh toán xong
 * mà chưa tạo vận đơn GHN; bước này gọi backend tạo vận đơn GHN theo từng người bán.
 */
export function usePrepareSale() {
  const done = useInvalidateSale();
  return useMutation({
    mutationFn: async (id: number) => {
      await http.patch<ApiResponse<Order>>(`/orders/${id}/status`, { status: 'processing' });
      return id;
    },
    onSuccess: done,
  });
}

/** Người bán huỷ đơn (khi còn Chờ xác nhận / Đã xác nhận). Server hoàn kho. */
export function useCancelSale() {
  const done = useInvalidateSale();
  return useMutation({
    mutationFn: async (id: number) => {
      await http.patch<ApiResponse<unknown>>(`/orders/${id}/cancel-sale`);
      return id;
    },
    onSuccess: done,
  });
}

/** Tạo lại vận đơn GHN đã bị từ chối (sau khi sửa địa chỉ lấy hàng). */
export function useRetryShipments() {
  const done = useInvalidateSale();
  return useMutation({
    mutationFn: async (id: number) => {
      const res = await http.post<ApiResponse<OrderShipment[]>>(`/orders/${id}/shipments/retry`);
      return res.data.data;
    },
    onSuccess: done,
  });
}

/**
 * GHN sandbox không có shipper thật: giả lập GHN đã lấy hàng để đơn sang
 * "Đang giao". Server chỉ cho chạy khi GHN_HOST là sandbox.
 */
export function useSimulatePickup() {
  const done = useInvalidateSale();
  return useMutation({
    mutationFn: async (id: number) => {
      await http.patch<ApiResponse<unknown>>(`/orders/${id}/sim-ghn`, { phase: 'shipping' });
      return id;
    },
    onSuccess: done,
  });
}
