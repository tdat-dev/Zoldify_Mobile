import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RemoteImage } from '@/components/ui/remote-image';
import { BackChevron } from '@/components/ui/back-chevron';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { Font, Palette, Radius } from '@/components/ui/theme';
import { useCancelOrder, useConfirmReceived, useOrder, usePayOrderWithWallet, useSyncPayosOrder } from '@/features/orders/api';
import { ChangePaymentButton, canChangePaymentMethod } from '@/features/orders/change-payment-button';
import { useOpenOrderPayosCheckout } from '@/features/orders/payos-checkout';
import { useMyReviewedProducts } from '@/features/reviews/api';
import { STATUS_META, type OrderStatus } from '@/features/orders/order-status';
import { apiErrorMessage } from '@/lib/api/error-message';
import { formatDateTime, formatVnd } from '@/lib/format';

// Các mốc theo dõi cho đơn bình thường (đơn huỷ hiển thị riêng).
const STEPS: { key: OrderStatus; label: string }[] = [
  { key: 'pending', label: 'Đặt hàng' },
  { key: 'confirmed', label: 'Xác nhận' },
  { key: 'processing', label: 'Chuẩn bị' },
  { key: 'shipping', label: 'Đang giao' },
  { key: 'delivered', label: 'Đã nhận' },
];

function Timeline({ status }: { status: OrderStatus }) {
  if (status === 'cancelled' || status === 'refunded') {
    return (
      <View style={styles.cancelled}>
        <Ionicons name="close-circle" size={20} color={Palette.neutralFg} />
        <Text variant="subheading" style={{ color: Palette.neutralFg }}>{STATUS_META[status].label}</Text>
      </View>
    );
  }
  const current = STEPS.findIndex((s) => s.key === status);
  return (
    <View style={styles.timeline}>
      {STEPS.map((s, i) => {
        const done = i <= current;
        return (
          <View key={s.key} style={styles.step}>
            <View style={styles.stepMark}>
              <View style={[styles.dot, done && styles.dotOn]}>
                {done ? <Ionicons name="checkmark" size={12} color={Palette.white} /> : null}
              </View>
              {i < STEPS.length - 1 ? <View style={[styles.line, i < current && styles.lineOn]} /> : null}
            </View>
            <Text variant="caption" style={[styles.stepLabel, done && styles.stepLabelOn]}>{s.label}</Text>
          </View>
        );
      })}
    </View>
  );
}

/** Chi tiết đơn: trạng thái (timeline), địa chỉ, món, tổng tiền, hành động. */
export default function OrderDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const { data: order, isPending, isError, refetch } = useOrder(Number(id));
  const cancel = useCancelOrder();
  const confirm = useConfirmReceived();
  // isPending của một hook chỉ theo lượt gọi cuối, mà ở đây gọi cho từng người bán.
  const [receiving, setReceiving] = useState(false);
  const pay = usePayOrderWithWallet();
  const openPayos = useOpenOrderPayosCheckout();
  const syncPayos = useSyncPayosOrder();
  // Món nào đã đánh giá: hỏi server (trước đây nhớ trên máy, lỗi H-01).
  const { data: reviewedSet } = useMyReviewedProducts();

  // Làm mới khi mở lại — trạng thái/timeline do người bán đổi ở server.
  useFocusEffect(
    useCallback(() => {
      refetch();
    }, [refetch]),
  );

  // Đơn PayOS chưa trả: mỗi lần mở màn hỏi thẳng PayOS một lần. Webhook có thể
  // tới chậm, mà người vừa quét QR xong quay lại đây thấy "Chưa trả" thì tưởng
  // mất tiền. `mutate` đổi danh tính mỗi lần render nên đi qua ref để effect
  // không tự chạy lại theo vòng làm mới đơn.
  const unpaidPayos =
    !!order &&
    !order.is_paid &&
    order.status === 'pending' &&
    (order.payment_method === 'payos' || order.payment_method === 'bank_transfer');
  const syncRef = useRef(syncPayos.mutate);
  useEffect(() => {
    syncRef.current = syncPayos.mutate;
  }, [syncPayos.mutate]);
  useFocusEffect(
    useCallback(() => {
      if (unpaidPayos) syncRef.current(Number(id));
    }, [unpaidPayos, id]),
  );

  const back = () => (router.canGoBack() ? router.back() : router.replace('/orders'));

  const header = (
    <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
      <BackChevron tone="light" onPress={back} />
      <Text variant="title">Chi tiết đơn</Text>
    </View>
  );

  if (isPending) {
    return (
      <View style={styles.root}>
        {header}
        <View style={styles.center}><ActivityIndicator size="large" color={Palette.brand} /></View>
      </View>
    );
  }
  if (isError || !order) {
    return (
      <View style={styles.root}>
        {header}
        <View style={styles.center}>
          <Text variant="heading">Không tải được đơn</Text>
          <View style={styles.cta}><Button title="Thử lại" onPress={() => refetch()} /></View>
        </View>
      </View>
    );
  }

  const items = order.items ?? [];
  const itemSellerIds = items.map((i) => i.product?.seller?.id).filter(Boolean) as number[];
  const shipSellerIds = (order.shipments ?? []).map((s) => s.seller?.id).filter(Boolean) as number[];
  const sellerIds = [...new Set([...itemSellerIds, ...shipSellerIds])];
  const canCancel = order.status === 'pending' || order.status === 'confirmed';
  const canReceive = order.status === 'shipping';
  const canReview = order.status === 'delivered';
  // Chọn ví lúc đặt mà trừ tiền chưa được (thiếu số dư...): đơn còn chờ và
  // chưa trả thì cho trả lại ngay tại đây.
  const canPayWallet = order.payment_method === 'wallet' && !order.is_paid && order.status === 'pending';
  // Chọn thẻ/QR PayOS mà chưa trả (đóng trang thanh toán, link hết hạn): mở lại
  // trang QR ngay tại đây. Đơn 'bank_transfer' là bản app cũ gửi lên, giữ cho
  // người đã lỡ đặt vẫn trả được.
  const canPayPayos =
    (order.payment_method === 'payos' || order.payment_method === 'bank_transfer') &&
    !order.is_paid &&
    order.status === 'pending';
  const canChangePay = canChangePaymentMethod(order);
  // Vận đơn GHN bị từ chối: nói rõ cho người mua thay vì để đơn nằm im ở "Đã
  // xác nhận" (lỗi H-08 test E2E, đơn ORD-20260930-785). Chỉ khi đơn còn chờ
  // gửi: đơn đã huỷ mà vẫn hứa "sẽ được giao" là nói sai (thấy khi test 05/10).
  const awaitingShipment = order.status === 'confirmed' || order.status === 'processing';
  const failedShipment = awaitingShipment
    ? order.shipments?.find((s) => s.status === 'failed')
    : undefined;

  const onPayWallet = () => {
    pay.mutate(order.id, {
      onSuccess: () => Alert.alert('Đã thanh toán', 'Đã trừ tiền trong ví cho đơn này.'),
      onError: (e) => Alert.alert('Chưa thanh toán được', apiErrorMessage(e, 'Chưa trừ được tiền trong ví.')),
    });
  };

  const onPayPayos = () => {
    openPayos.mutate(order.id, {
      onError: (e) =>
        Alert.alert('Chưa mở được trang thanh toán', apiErrorMessage(e, 'Thử lại sau nhé.')),
    });
  };

  // Xác nhận cho TẤT CẢ người bán trong đơn cùng lúc, chờ hết rồi báo MỘT lần.
  const doReceive = async () => {
    if (sellerIds.length === 0) {
      Alert.alert('Chưa xác nhận được', 'Không tìm thấy thông tin người bán trong đơn này. Tải lại trang rồi thử lại nhé.');
      return;
    }
    setReceiving(true);
    const results = await Promise.allSettled(
      sellerIds.map((sid) => confirm.mutateAsync({ orderId: order.id, sellerId: sid })),
    );
    setReceiving(false);
    const failed = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
    if (failed.length === 0) {
      Alert.alert('Đã xác nhận nhận hàng', 'Cảm ơn bạn. Giờ bạn có thể đánh giá món đã mua.');
      return;
    }
    const reason = apiErrorMessage(failed[0].reason);
    Alert.alert(
      'Chưa xác nhận xong',
      failed.length === results.length
        ? reason
        : `Đã xác nhận ${results.length - failed.length}/${results.length} người bán. Phần còn lại chưa được: ${reason}`,
    );
  };

  // Nhận hàng là giải ngân cho người bán, huỷ đơn không hoàn tác được: hỏi lại trước.
  const onReceive = () =>
    Alert.alert(
      'Bạn đã nhận đủ hàng?',
      'Xác nhận xong, tiền được chuyển cho người bán và không lấy lại được. Chỉ bấm khi đã nhận và kiểm tra hàng.',
      [
        { text: 'Chưa', style: 'cancel' },
        { text: 'Đã nhận hàng', onPress: () => void doReceive() },
      ],
    );

  const onCancel = () =>
    Alert.alert('Huỷ đơn này?', 'Đơn bị huỷ thì không hoàn tác được.', [
      { text: 'Không huỷ', style: 'cancel' },
      { text: 'Huỷ đơn', style: 'destructive', onPress: () => cancel.mutate(order.id) },
    ]);

  return (
    <View style={styles.root}>
      {header}
      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <View style={styles.card}>
          <View style={styles.codeRow}>
            <Text variant="caption" style={styles.code}>#{order.order_code}</Text>
            {order.tracking_code ? <Text variant="caption">Vận đơn: {order.tracking_code}</Text> : null}
          </View>
          <Timeline status={order.status} />
          {/* Đơn đã trả rồi bị huỷ thì tiền về ví (backend giữ is_paid). Trước
              đây màn chỉ ghi "Đã huỷ", người mua phải tự mở ví đoán xem đã
              được hoàn chưa (test máy ảo 27/10). */}
          {(order.status === 'cancelled' || order.status === 'refunded') && order.is_paid ? (
            <View style={styles.refund}>
              <Ionicons name="wallet-outline" size={16} color={Palette.successFg} />
              <Text variant="caption" style={styles.refundText}>
                Đã hoàn {formatVnd(order.final_amount, order.currency)} vào ví Zoldify.
              </Text>
            </View>
          ) : null}
          {failedShipment ? (
            <View style={styles.shipFail}>
              <Ionicons name="alert-circle-outline" size={16} color={Palette.dangerFg} />
              <Text variant="caption" style={styles.shipFailText}>
                Người bán chưa tạo được vận đơn GHN
                {failedShipment.error ? `: ${failedShipment.error}` : ''}. Đơn sẽ được giao khi
                người bán tạo lại vận đơn.
              </Text>
            </View>
          ) : null}
        </View>

        <View style={styles.card}>
          <Text variant="heading" style={styles.h}>Giao tới</Text>
          <Text variant="subheading">{order.receiver_name} · {order.receiver_phone}</Text>
          <Text variant="bodyMuted" style={styles.addr}>{fullAddress(order)}</Text>
        </View>

        {/* Ngày đặt, cách thanh toán: trước đây không hiện (D-13, E2E 02/11).
            Lý do huỷ chưa có vì API đơn hàng chưa trả trường này. */}
        <View style={styles.card}>
          <Text variant="heading" style={styles.h}>Thông tin đơn</Text>
          {order.created_at ? (
            <View style={styles.sumRow}>
              <Text variant="bodyMuted">Ngày đặt</Text>
              <Text style={styles.sumV}>{formatDateTime(order.created_at)}</Text>
            </View>
          ) : null}
          <View style={styles.sumRow}>
            <Text variant="bodyMuted">Thanh toán</Text>
            <Text style={styles.sumV}>{PAYMENT_LABEL[order.payment_method] ?? order.payment_method}</Text>
          </View>
          <View style={styles.sumRow}>
            <Text variant="bodyMuted">Trạng thái tiền</Text>
            <Text style={styles.sumV}>
              {order.is_paid
                ? `Đã trả${order.paid_at ? ` lúc ${formatDateTime(order.paid_at)}` : ''}`
                : order.payment_method === 'cod'
                  ? 'Trả khi nhận hàng'
                  : 'Chưa trả'}
            </Text>
          </View>
          {order.note ? (
            <View style={styles.noteRow}>
              <Text variant="bodyMuted">Ghi chú</Text>
              <Text variant="body">{order.note}</Text>
            </View>
          ) : null}
        </View>

        <View style={styles.card}>
          <Text variant="heading" style={styles.h}>{items.length} món</Text>
          <View style={styles.items}>
            {items.map((it) => {
              const pid = it.product?.id;
              const reviewed = pid ? (reviewedSet?.has(pid) ?? false) : false;
              return (
                <View key={it.id} style={styles.itemGroup}>
                  <View style={styles.itemRow}>
                    <View style={styles.thumb}>
                      <RemoteImage path={it.product_image} thumb style={styles.thumbImg} contentFit="cover" />
                    </View>
                    <View style={styles.itemBody}>
                      <Text variant="body" numberOfLines={2}>{it.product_name}</Text>
                      <Text variant="caption">{formatVnd(it.price, order.currency)}{it.quantity > 1 ? ` × ${it.quantity}` : ''}</Text>
                    </View>
                    <Text style={styles.itemTotal}>{formatVnd(it.subtotal, order.currency)}</Text>
                  </View>
                  {canReview && pid ? (
                    reviewed ? (
                      <View style={styles.reviewedTag}>
                        <Ionicons name="checkmark-circle" size={14} color={Palette.successFg} />
                        <Text style={styles.reviewedText}>Đã đánh giá</Text>
                      </View>
                    ) : (
                      <Pressable
                        style={styles.reviewBtn}
                        onPress={() =>
                          router.push({ pathname: '/write-review/[id]', params: { id: pid, orderId: order.id } })
                        }>
                        <Ionicons name="star-outline" size={14} color={Palette.brand} />
                        <Text style={styles.reviewBtnText}>Đánh giá</Text>
                      </Pressable>
                    )
                  ) : null}
                </View>
              );
            })}
          </View>
        </View>

        <View style={styles.card}>
          <View style={styles.sumRow}>
            <Text variant="bodyMuted">Tiền hàng</Text>
            <Text style={styles.sumV}>{formatVnd(order.total_amount, order.currency)}</Text>
          </View>
          <View style={styles.sumRow}>
            <Text variant="bodyMuted">Phí vận chuyển</Text>
            <Text style={styles.sumV}>{Number(order.shipping_fee ?? 0) === 0 ? 'Miễn phí' : formatVnd(Number(order.shipping_fee), order.currency)}</Text>
          </View>
          {Number(order.discount_amount ?? 0) > 0 ? (
            <View style={styles.sumRow}>
              <Text variant="bodyMuted">Giảm giá</Text>
              <Text style={styles.sumV}>-{formatVnd(Number(order.discount_amount), order.currency)}</Text>
            </View>
          ) : null}
          <View style={[styles.sumRow, styles.sumTotal]}>
            <Text variant="subheading">Tổng cộng</Text>
            <Text style={styles.total}>{formatVnd(order.final_amount, order.currency)}</Text>
          </View>
        </View>

        {canPayWallet || canPayPayos || canChangePay || canReceive || canCancel ? (
          <View style={styles.actions}>
            {canPayWallet ? (
              <Button
                title={pay.isPending ? 'Đang trừ ví…' : 'Trả bằng ví'}
                onPress={onPayWallet}
                loading={pay.isPending}
              />
            ) : null}
            {canPayPayos ? (
              <Button
                title={openPayos.isPending ? 'Đang mở…' : 'Thanh toán bằng PayOS'}
                onPress={onPayPayos}
                loading={openPayos.isPending}
              />
            ) : null}
            {canChangePay ? <ChangePaymentButton order={order} /> : null}
            {canReceive ? (
              <Button
                title={receiving ? 'Đang xác nhận…' : 'Đã nhận hàng'}
                onPress={onReceive}
                loading={receiving}
              />
            ) : null}
            {canCancel ? (
              <Button
                title={cancel.isPending ? 'Đang huỷ…' : 'Huỷ đơn'}
                variant="secondary"
                onPress={onCancel}
                loading={cancel.isPending}
              />
            ) : null}
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const PAYMENT_LABEL: Record<string, string> = {
  cod: 'Tiền mặt khi nhận hàng (COD)',
  wallet: 'Ví Zoldify',
  payos: 'Chuyển khoản qua PayOS',
  bank_transfer: 'Chuyển khoản ngân hàng',
  momo: 'MoMo',
  vnpay: 'VNPay',
};

/**
 * Địa chỉ giao đầy đủ. Có đơn chỉ lưu "số nhà, phường" trong shipping_address
 * còn quận/tỉnh nằm ở cột riêng (E2E 02/11: "1 Smoke C5, Phường Xuân Phương"):
 * ghép thêm phần còn thiếu.
 */
function fullAddress(order: { shipping_address?: string; district?: string; province?: string }): string {
  let addr = order.shipping_address ?? '';
  const has = (part: string) => addr.toLowerCase().includes(part.toLowerCase());
  for (const part of [order.district, order.province]) {
    if (part && !has(part)) addr = addr ? `${addr}, ${part}` : part;
  }
  return addr;
}

const styles = StyleSheet.create({
  noteRow: { gap: 2, paddingVertical: 4 },
  root: { flex: 1, backgroundColor: Palette.surfacePage },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Palette.white,
    paddingHorizontal: 12,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: Palette.line,
  },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  cta: { alignSelf: 'stretch', paddingHorizontal: 24 },
  body: { padding: 12, gap: 12 },
  card: {
    backgroundColor: Palette.white,
    borderRadius: Radius.card,
    borderWidth: 1,
    borderColor: Palette.line,
    padding: 14,
  },
  codeRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 16 },
  code: { fontFamily: Font.semibold, color: Palette.inkMuted },
  shipFail: { flexDirection: 'row', gap: 6, marginTop: 12, alignItems: 'flex-start' },
  shipFailText: { flex: 1, color: Palette.dangerFg },
  h: { marginBottom: 10 },
  addr: { marginTop: 4 },
  timeline: { flexDirection: 'row', justifyContent: 'space-between' },
  step: { flex: 1, alignItems: 'center' },
  stepMark: { width: '100%', alignItems: 'center' },
  dot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: Palette.lineStrong,
    backgroundColor: Palette.white,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  dotOn: { backgroundColor: Palette.brand, borderColor: Palette.brand },
  line: { position: 'absolute', top: 10, left: '50%', right: '-50%', height: 2, backgroundColor: Palette.lineStrong },
  lineOn: { backgroundColor: Palette.brand },
  stepLabel: { marginTop: 6, textAlign: 'center', fontSize: 10.5 },
  stepLabelOn: { color: Palette.brand, fontFamily: Font.semibold },
  cancelled: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 4 },
  refund: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radius.control,
    backgroundColor: Palette.successBg,
  },
  refundText: { flex: 1, color: Palette.successFg },
  items: { gap: 12 },
  itemGroup: { gap: 8 },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  reviewBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: Radius.control,
    borderWidth: 1,
    borderColor: Palette.brand,
    marginLeft: 64,
  },
  reviewBtnText: { fontFamily: Font.semibold, fontSize: 12.5, color: Palette.brand },
  reviewedTag: { flexDirection: 'row', alignItems: 'center', gap: 5, marginLeft: 64 },
  reviewedText: { fontFamily: Font.medium, fontSize: 12.5, color: Palette.successFg },
  thumb: { width: 52, height: 52, borderRadius: Radius.control, backgroundColor: Palette.surfaceSunken, overflow: 'hidden' },
  thumbImg: { width: '100%', height: '100%' },
  itemBody: { flex: 1, gap: 2 },
  itemTotal: { fontFamily: Font.bold, fontSize: 14, color: Palette.price, fontVariant: ['tabular-nums'] },
  sumRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 },
  sumV: { fontFamily: Font.semibold, fontSize: 14, color: Palette.ink, fontVariant: ['tabular-nums'] },
  sumTotal: { borderTopWidth: 1, borderTopColor: Palette.line, marginTop: 6, paddingTop: 10 },
  total: { fontFamily: Font.extrabold, fontSize: 18, color: Palette.price, fontVariant: ['tabular-nums'] },
  actions: { gap: 10 },
});
