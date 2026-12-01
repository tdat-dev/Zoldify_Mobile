import { useQueryClient } from '@tanstack/react-query';
import { useScrollToTop } from 'expo-router';
import { useCallback, useRef } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { ScreenStatusBar } from '@/components/ui/screen-status-bar';
import { Text } from '@/components/ui/text';
import { Palette } from '@/components/ui/theme';
import { categoryKeys } from '@/features/categories/api';
import { productKeys, useInfiniteProducts } from '@/features/products/api';
import { ProductCard } from '@/features/products/components/product-card';
import { ProductGridSkeleton } from '@/features/products/components/product-grid-skeleton';
import { HomeHeader } from '@/features/products/components/home-header';
import { ProductRail } from '@/features/products/components/product-rail';
import { FollowingRail } from '@/features/products/components/following-rail';
import { TrustStrip } from '@/features/products/components/trust-strip';
import { QuickLinks } from '@/features/products/components/quick-links';
import { CategoryChips } from '@/features/categories/components/category-chips';
import { publicSettingsKeys } from '@/features/settings/api';
import { apiErrorMessage } from '@/lib/api/error-message';

/**
 * Trang chủ theo tư duy CHỢ ĐỒ CŨ (xem docs/ba-home-cho-do-cu.md):
 * header → lối tắt → chip danh mục → "Mới về" (cuộn ngang) → "Dạo chợ" (feed
 * 2 cột CUỘN VÔ HẠN, khối chính). Khách chưa đăng nhập vẫn lượn được.
 */
export default function HomeScreen() {
  // Đang ở Trang chủ mà bấm lại tab Trang chủ thì cuộn về đầu, như mọi app
  // (D-09, E2E 02/11). Thanh tab tự dựng vẫn phát sự kiện tabPress nên hook
  // chuẩn của react-navigation bắt được.
  const listRef = useRef<FlatList>(null);
  useScrollToTop(listRef);
  const qc = useQueryClient();

  const {
    data,
    isPending,
    isError,
    error,
    refetch,
    isRefetching,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteProducts(10);

  const handleRefresh = useCallback(() => {
    void refetch();
    void qc.invalidateQueries({ queryKey: categoryKeys.all });
    void qc.invalidateQueries({ queryKey: productKeys.lists() });
    void qc.invalidateQueries({ queryKey: publicSettingsKeys.all });
  }, [qc, refetch]);

  const items = data?.pages.flatMap((p) => p.result) ?? [];

  if (isPending) {
    return (
      <View style={styles.root}>
        <ScreenStatusBar style="light" />
        <HomeHeader />
        <ProductGridSkeleton count={6} />
      </View>
    );
  }

  // Lỗi ở trang kế tiếp KHÔNG được thay cả feed: đã có dữ liệu thì giữ nguyên
  // danh sách + vị trí cuộn, chỉ báo lỗi ở cuối lưới (xem ListFooterComponent).
  if (isError && !data) {
    return (
      <View style={styles.root}>
        <ScreenStatusBar style="light" />
        <HomeHeader />
        <View style={styles.fill}>
          <Text variant="heading">Không tải được sản phẩm</Text>
          <Text variant="bodyMuted" style={styles.hint}>
            {apiErrorMessage(error, 'Vui lòng thử lại.')}
          </Text>
          <View style={styles.retry}>
            <Button title="Thử lại" onPress={() => refetch()} />
          </View>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <ScreenStatusBar style="light" />
      <HomeHeader />
      <FlatList
        ref={listRef}
        data={items}
        keyExtractor={(item) => String(item.id)}
        numColumns={2}
        columnWrapperStyle={styles.column}
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
        refreshing={isRefetching}
        onRefresh={handleRefresh}
        onEndReachedThreshold={0.5}
        onEndReached={() => {
          if (hasNextPage && !isFetchingNextPage) fetchNextPage();
        }}
        ListHeaderComponent={
          <View style={styles.header}>
            <QuickLinks />
            <TrustStrip />
            <CategoryChips />
            <ProductRail title="Mới về" sort="newest" />
            <FollowingRail />
            <ProductRail title="Món được săn" sort="most_viewed" />
            <Text variant="heading" style={styles.sectionTitle}>Dạo chợ</Text>
          </View>
        }
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text variant="bodyMuted">Chưa có món nào trong chợ.</Text>
          </View>
        }
        ListFooterComponent={
          isFetchingNextPage ? (
            <View style={styles.footer}>
              <ActivityIndicator color={Palette.brand} />
            </View>
          ) : isError ? (
            <View style={styles.footer}>
              <Text variant="bodyMuted" style={styles.footerError}>
                Không tải thêm được món mới. {apiErrorMessage(error, 'Vui lòng thử lại.')}
              </Text>
              <Button title="Thử lại" onPress={() => refetch()} />
            </View>
          ) : !hasNextPage && items.length > 0 ? (
            <Text style={styles.end}>Hết rồi — bạn đã lượn hết chợ.</Text>
          ) : null
        }
        renderItem={({ item }) => <ProductCard product={item} />}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Palette.surfacePage },
  fill: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 24 },
  hint: { textAlign: 'center' },
  retry: { marginTop: 8, alignSelf: 'stretch', paddingHorizontal: 24 },
  // Header khối kéo mép ngang riêng vì rail/chip cần chạm mép; grid có padding 12.
  header: { marginHorizontal: -12, marginTop: -12, paddingTop: 12 },
  list: { padding: 12, gap: 18 },
  column: { gap: 12 },
  sectionTitle: { marginBottom: 2, paddingHorizontal: 12 },
  empty: { paddingVertical: 48, alignItems: 'center' },
  footer: { paddingVertical: 20, alignItems: 'center', gap: 8 },
  footerError: { textAlign: 'center', paddingHorizontal: 24 },
  end: { textAlign: 'center', paddingVertical: 20, color: Palette.inkFaint, fontSize: 12.5 },
});
