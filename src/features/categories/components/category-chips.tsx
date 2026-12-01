import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { RemoteImage } from '@/components/ui/remote-image';
import { Text } from '@/components/ui/text';
import { Font, Palette, Radius } from '@/components/ui/theme';
import { useCategories } from '@/features/categories/api';

/**
 * Dải danh mục cuộn ngang đồng bộ trực tiếp từ Admin (`GET /categories`):
 * ưu tiên hiển thị ảnh Admin tải lên (`category.image`) trên nền trắng giống
 * `CategoryTiles` của web; danh mục chưa có ảnh hoặc ảnh lỗi mới lùi về icon
 * Ionicons đoán theo từ khoá.
 */
function iconFor(name: string): keyof typeof Ionicons.glyphMap {
  const n = name.toLowerCase();
  if (n.includes('nấu') || n.includes('bếp') || n.includes('gia dụng')) return 'restaurant';
  if (n.includes('thể thao') || n.includes('bóng')) return 'football';
  if (n.includes('quần') || n.includes('áo') || n.includes('thời trang')) return 'shirt';
  if (n.includes('điện thoại') || n.includes('phone')) return 'phone-portrait';
  if (n.includes('laptop') || n.includes('máy tính')) return 'laptop';
  if (n.includes('tablet') || n.includes('máy tính bảng')) return 'tablet-portrait';
  if (n.includes('tai nghe') || n.includes('âm thanh')) return 'headset';
  if (n.includes('đồng hồ') || n.includes('watch')) return 'watch';
  if (n.includes('phụ kiện')) return 'glasses';
  if (n.includes('sách') || n.includes('văn phòng')) return 'book';
  if (n.includes('mẹ') || n.includes('bé') || n.includes('trẻ')) return 'happy';
  if (n.includes('làm đẹp') || n.includes('mỹ phẩm')) return 'sparkles';
  return 'pricetag';
}

export function CategoryChips() {
  const { data } = useCategories();
  if (!data || data.length === 0) return null;

  return (
    <View style={styles.card}>
      <Text variant="label" style={styles.title}>
        DANH MỤC
      </Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}>
        {data.map((c) => {
          const customImage = typeof c.image === 'string' ? c.image.trim() : '';
          const fallbackIcon = (
            <View style={styles.iconWrap}>
              <Ionicons name={iconFor(c.name)} size={20} color={Palette.brand} />
            </View>
          );
          return (
            <Pressable
              key={c.id}
              style={styles.tile}
              accessibilityRole="button"
              accessibilityLabel={c.name}
              onPress={() =>
                router.push({ pathname: '/category/[id]', params: { id: c.id, name: c.name } })
              }>
              <View style={styles.thumb}>
                {customImage ? (
                  <RemoteImage
                    path={customImage}
                    style={styles.img}
                    contentFit="contain"
                    transition={120}
                    fallback={fallbackIcon}
                  />
                ) : (
                  fallbackIcon
                )}
              </View>
              <Text style={styles.tileText} numberOfLines={2}>
                {c.name}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.card,
    paddingTop: 12,
    paddingBottom: 14,
    marginBottom: 14,
  },
  title: {
    paddingHorizontal: 12,
    marginBottom: 10,
    color: Palette.inkMuted,
    letterSpacing: 0.4,
  },
  row: { gap: 8, paddingHorizontal: 12 },
  tile: {
    width: 78,
    alignItems: 'center',
    gap: 6,
  },
  thumb: {
    width: 52,
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
  },
  img: {
    width: 48,
    height: 48,
  },
  iconWrap: {
    width: 44,
    height: 44,
    borderRadius: Radius.card,
    backgroundColor: Palette.brandTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileText: {
    textAlign: 'center',
    fontFamily: Font.medium,
    fontSize: 12,
    lineHeight: 15,
    color: Palette.ink,
  },
});
