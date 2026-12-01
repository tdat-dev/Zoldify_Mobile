import Ionicons from '@expo/vector-icons/Ionicons';
import { router, type Href } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { Palette, Radius } from '@/components/ui/theme';
import { useAuthStore } from '@/features/auth/store';
import { useProfile } from '@/features/auth/api';
import { RelatedRail } from '@/features/products/components/related-rail';

/** Một dòng lối tắt trong Tài khoản — icon + nhãn + chevron, phẳng hairline. */
function MenuRow({
  icon,
  label,
  onPress,
  first,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  first?: boolean;
}) {
  return (
    <Pressable style={[styles.row, first && styles.rowFirst]} onPress={onPress}>
      <Ionicons name={icon} size={20} color={Palette.inkMuted} />
      <Text variant="body" style={styles.rowLabel}>{label}</Text>
      <Ionicons name="chevron-forward" size={18} color={Palette.inkFaint} />
    </Pressable>
  );
}

/** Tab Tài khoản: khách -> mời đăng nhập; đã đăng nhập -> tên + đăng xuất. */
export default function AccountScreen() {
  const insets = useSafeAreaInsets();
  const status = useAuthStore((s) => s.status);
  const user = useAuthStore((s) => s.user);
  const signOut = useAuthStore((s) => s.signOut);
  const hydrate = useAuthStore((s) => s.hydrate);
  // Đã có mật khẩu chưa → menu hiện "Đặt mật khẩu" cho tài khoản Google.
  const { data: profile } = useProfile(status === 'signedIn');
  const hasPassword = profile?.has_password;

  // Người bán mới có khu quản lý shop; buyer chỉ được mời "bắt đầu bán hàng".
  const isSeller = user ? ['seller', 'admin', 'moderator'].includes(user.role) : false;

  return (
    <View style={styles.root}>
      <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
        <Text variant="title">Tôi</Text>
      </View>

      {status === 'signedIn' && user ? (
        <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
          <Pressable style={styles.identity} onPress={() => router.push('/profile/edit' as Href)}>
            <Avatar name={user.full_name} uri={(user as { avatar?: string }).avatar} size={48} />
            <View style={styles.who}>
              <Text variant="subheading">{user.full_name}</Text>
              <Text variant="caption">{user.email}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={Palette.inkFaint} />
          </Pressable>

          <View style={styles.menu}>
            <MenuRow icon="receipt-outline" label="Đơn mua" first onPress={() => router.push('/orders')} />
            <MenuRow icon="wallet-outline" label="Ví của tôi" onPress={() => router.push('/wallet' as Href)} />
            <MenuRow icon="chatbubbles-outline" label="Tin nhắn" onPress={() => router.push('/messages' as Href)} />
            <MenuRow icon="heart-outline" label="Đã lưu" onPress={() => router.push('/saved' as Href)} />
            <MenuRow icon="storefront-outline" label="Shop đang theo dõi" onPress={() => router.push('/following' as Href)} />
            <MenuRow icon="location-outline" label="Địa chỉ của tôi" onPress={() => router.push('/addresses' as Href)} />
            {/* Buyer chưa bán: mời bắt đầu bán (cùng dẫn tới cài đặt shop lần đầu). */}
            {!isSeller ? (
              <MenuRow icon="pricetags-outline" label="Bắt đầu bán hàng" onPress={() => router.push('/shop/settings')} />
            ) : null}
          </View>

          {/* Người bán mới có khu quản lý shop riêng (sau: Ví/Doanh thu). */}
          {isSeller ? (
            <View>
              <Text variant="label" style={styles.sectionLabel}>Người bán</Text>
              <View style={styles.menu}>
                <MenuRow icon="cube-outline" label="Đơn bán" first onPress={() => router.push('/sales' as Href)} />
                {/* Xem đúng trang người mua thấy: trước đây chỉ vào được bằng cách
                    mở một món của mình rồi bấm vào tên người bán. */}
                <MenuRow
                  icon="eye-outline"
                  label="Xem shop của tôi"
                  onPress={() =>
                    router.push({
                      pathname: '/shop/[id]',
                      params: {
                        id: String(user.id),
                        name: user.full_name,
                        avatar: (user as { avatar?: string }).avatar ?? '',
                      },
                    })
                  }
                />
                <MenuRow icon="storefront-outline" label="Cài đặt shop" onPress={() => router.push('/shop/settings')} />
              </View>
            </View>
          ) : null}

          {/* Hàng đang bán của tôi — tự ẩn nếu chưa đăng món nào. */}
          <View style={styles.railWrap}>
            <RelatedRail title="Hàng đang bán" filters={{ seller_id: user.id, includeSold: true }} excludeId={0} />
          </View>

          <View style={styles.menu}>
            <MenuRow icon="lock-closed-outline" label={hasPassword === false ? 'Đặt mật khẩu' : 'Đổi mật khẩu'} first onPress={() => router.push('/change-password' as Href)} />
            <MenuRow icon="trash-outline" label="Xoá tài khoản" onPress={() => router.push('/delete-account' as Href)} />
          </View>

          <View style={styles.actions}>
            <Button title="Đăng xuất" variant="ghost" onPress={() => signOut()} />
          </View>
        </ScrollView>
      ) : status === 'unverified' ? (
        // Token còn nhưng mất mạng lúc mở app chưa xác minh được: nói thật là
        // ngoại tuyến, hứa giữ phiên, cho bấm thử lại — không mời đăng nhập.
        <View style={styles.center}>
          <Text variant="heading" style={styles.line}>Đang ngoại tuyến</Text>
          <Text variant="bodyMuted" style={styles.line}>
            Phiên đăng nhập của bạn vẫn được giữ. Bật lại mạng rồi thử — hoặc bấm thử lại nhé.
          </Text>
          <View style={styles.cta}>
            <Button title="Thử lại" onPress={() => hydrate()} />
          </View>
        </View>
      ) : (
        <View style={styles.center}>
          <Text variant="heading" style={styles.line}>Chào bạn ở Zoldify</Text>
          <Text variant="bodyMuted" style={styles.line}>
            Đăng nhập để mua bán, theo dõi đơn và nhắn với người bán.
          </Text>
          <View style={styles.cta}>
            <Button title="Đăng nhập" onPress={() => router.push('/login')} />
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Palette.surfacePage },
  header: {
    backgroundColor: Palette.white,
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: Palette.line,
  },
  body: { padding: 16, gap: 20 },
  identity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.line,
    borderRadius: 4,
    padding: 16,
  },
  who: { flex: 1, gap: 2 },
  menu: {
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.line,
    borderRadius: Radius.card,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 15,
    borderTopWidth: 1,
    borderTopColor: Palette.line,
  },
  rowFirst: { borderTopWidth: 0 },
  rowLabel: { flex: 1 },
  sectionLabel: { marginBottom: 8, marginLeft: 4, color: Palette.inkMuted },
  railWrap: { marginHorizontal: -16 },
  actions: { gap: 10 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 24 },
  line: { textAlign: 'center' },
  cta: { marginTop: 8, alignSelf: 'stretch', paddingHorizontal: 16 },
});
