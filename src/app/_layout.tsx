import {
  BeVietnamPro_400Regular,
  BeVietnamPro_500Medium,
  BeVietnamPro_600SemiBold,
  BeVietnamPro_700Bold,
  BeVietnamPro_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/be-vietnam-pro';
import { onlineManager, QueryClientProvider } from '@tanstack/react-query';
import {
  DarkTheme,
  DefaultTheme,
  ErrorBoundaryProps,
  router,
  Stack,
  ThemeProvider,
} from 'expo-router';
import * as Network from 'expo-network';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Alert, AppState, Pressable, Text, View, useColorScheme } from 'react-native';
import { KeyboardProvider } from 'react-native-keyboard-controller';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { useAuthStore } from '@/features/auth/store';
import { usePushNotifications } from '@/features/notifications/push';
import {
  isMaintenanceEnabled,
  publicSettingsKeys,
  usePublicSettings,
} from '@/features/settings/api';
import { useWishlistStore } from '@/features/wishlist/store';
import { setOnSessionExpired } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';

// Giữ splash gốc trên màn hình cho tới khi ta chủ động ẩn. Gọi ở scope
// module (chạy lúc import), không đặt trong component.
SplashScreen.preventAutoHideAsync();

/** Mở app vào vùng duyệt sản phẩm, không phải màn đăng nhập. */
export const unstable_settings = {
  initialRouteName: '(app)',
};

/**
 * Lưới an toàn cuối cùng: render lỗi thay vì app trắng/crash. Expo Router
 * tự bắt lỗi render trong cây con và hiện component này. Các luồng nhạy
 * cảm (checkout, payment, chat) nên có ErrorBoundary riêng của chúng.
 */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return (
    <View className="flex-1 items-center justify-center gap-3 bg-white px-6">
      <Text className="text-center text-lg font-bold text-slate-900">
        Có gì đó trục trặc
      </Text>
      <Text className="text-center text-sm text-slate-500">{error.message}</Text>
      <Pressable onPress={retry} className="mt-2 rounded-lg bg-brand px-5 py-3">
        <Text className="font-semibold text-white">Thử lại</Text>
      </Pressable>
    </View>
  );
}

/**
 * Mô hình ecommerce: mở app là vào thẳng vùng duyệt (app) — khách chưa
 * đăng nhập vẫn xem/tìm sản phẩm được (backend để /products @Public). Nhóm
 * (auth) chỉ được đẩy lên khi khách chủ động đăng nhập hoặc chạm một hành
 * động cần tài khoản (mua/bán/giỏ/chat). Không còn Stack.Protected chặn.
 */
function RootNavigator({ appReady }: { appReady: boolean }) {
  const status = useAuthStore((s) => s.status);
  const hydrated = status !== 'hydrating' && appReady;
  const { data: publicSettings, refetch: refetchSettings, isFetching: checkingSettings } =
    usePublicSettings();
  const maintenance = isMaintenanceEnabled(publicSettings);

  return (
    <>
      {/* Mặc định cho mọi màn header trắng: icon tối. Không để "auto" vì máy bật
          dark mode sẽ ra icon trắng trên nền trắng. Màn header xanh tự đè bằng
          ScreenStatusBar khi đang hiện. */}
      <StatusBar style="dark" />
      {/* Chỉ dựng màn khi font đã nạp (hoặc nạp lỗi). Dựng sớm thì Android đo
          chữ bằng font hệ thống, font Be Vietnam Pro nạp xong rộng hơn nhưng
          khung không đo lại nên chữ bị cắt, VD "Mọi giá" thành "Mọi …" (D-10).
          Native splash vẫn che màn trong lúc chờ. */}
      {appReady &&
        (maintenance ? (
          <View className="flex-1 items-center justify-center gap-3 bg-white px-6">
            <Text className="text-center text-xl font-bold text-slate-900">
              {publicSettings?.site_name?.trim() || 'Zoldify'} đang bảo trì
            </Text>
            <Text className="text-center text-sm leading-5 text-slate-600">
              Hệ thống đang được nâng cấp. Bạn vui lòng quay lại sau ít phút nhé.
            </Text>
            {publicSettings?.contact_email?.trim() ? (
              <Text className="text-center text-xs text-slate-500">
                Liên hệ: {publicSettings.contact_email.trim()}
              </Text>
            ) : null}
            <Pressable
              onPress={() => refetchSettings()}
              disabled={checkingSettings}
              className="mt-2 rounded-lg bg-brand px-5 py-3">
              <Text className="font-semibold text-white">
                {checkingSettings ? 'Đang kiểm tra...' : 'Thử lại'}
              </Text>
            </Pressable>
          </View>
        ) : (
          <Stack screenOptions={{ headerShown: false }}>
            <Stack.Screen name="(app)" />
            <Stack.Screen name="(auth)" />
          </Stack>
        ))}

      {/*
        Chỉ dựng overlay khi ĐÃ hydrate xong. Trong lúc đọc token, native
        splash (preventAutoHideAsync) che toàn màn — nhóm route bên dưới có
        thể là (auth) nhưng người dùng không thấy. Hydrate xong mới mount
        overlay: nó ẩn native splash rồi chạy reveal, để lộ đúng nhóm màn
        hình. Nhờ vậy KHÔNG nháy màn login trước khi biết đã đăng nhập chưa.
      */}
      {hydrated && <AnimatedSplashOverlay />}
    </>
  );
}

export default function RootLayout() {
  const colorScheme = useColorScheme();
  const hydrate = useAuthStore((s) => s.hydrate);
  const sessionExpired = useAuthStore((s) => s.sessionExpired);
  const authStatus = useAuthStore((s) => s.status);
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const setWishlistOwner = useWishlistStore((s) => s.setOwner);

  const [fontsLoaded, fontError] = useFonts({
    BeVietnamPro_400Regular,
    BeVietnamPro_500Medium,
    BeVietnamPro_600SemiBold,
    BeVietnamPro_700Bold,
    BeVietnamPro_800ExtraBold,
  });

  // Push (FCM): đăng ký token khi đăng nhập + điều hướng khi bấm thông báo.
  usePushNotifications();

  useEffect(() => {
    // Đọc token lúc mở app, xác định phiên.
    hydrate();

    // Tầng mạng không tự điều hướng; 401 -> xoá phiên, màn cần tài khoản tự đổi
    // thành lời mời đăng nhập. client.ts không cần biết gì về router. Phải nói
    // cho người dùng biết, không thì app lẳng lặng thành khách giữa chừng.
    setOnSessionExpired(() => {
      if (!sessionExpired()) return;
      Alert.alert('Phiên đăng nhập đã hết', 'Bạn đăng nhập lại để tiếp tục nhé.', [
        { text: 'Để sau', style: 'cancel' },
        { text: 'Đăng nhập', onPress: () => router.push('/login') },
      ]);
    });
  }, [hydrate, sessionExpired]);

  // Danh sách "đã lưu" đi theo TÀI KHOẢN, không theo máy: đổi người đăng nhập
  // là đổi danh sách (lỗi H-06 test E2E). Chờ auth đọc xong phiên mới biết là
  // ai, tránh nạp nhầm danh sách khách rồi mới đổi.
  useEffect(() => {
    if (authStatus === 'hydrating') return;
    void setWishlistOwner(authStatus === 'signedIn' ? userId : null);
  }, [authStatus, userId, setWishlistOwner]);

  // Mạng là nguồn cho TanStack Query (offline thì tạm dừng, có mạng tự gọi
  // lại) VÀ là lúc kiểm tra lại phiên: mở app khi mất mạng thì hydrate chốt
  // `unverified` (token còn, chưa xác minh được) — nếu không nghe mạng trở
  // lại, app đứng im ở trạng thái khách cho tới khi người dùng tắt-mở app.
  useEffect(() => {
    const onlineOf = (state: Network.NetworkState) =>
      state.isConnected !== false && state.isInternetReachable !== false;

    const recheckSession = () => {
      const { status, hydrate } = useAuthStore.getState();
      if (status !== 'unverified') return;
      void hydrate();
    };

    const setOnline = (state: Network.NetworkState) => {
      const online = onlineOf(state);
      onlineManager.setOnline(online);
      if (online) recheckSession();
    };

    // Trạng thái ban đầu (lắng nghe chỉ báo khi ĐỔI, có thể bỏ lỡ trạng thái
    // lúc đăng ký). Trạng thái đầu cũng quyết định query có chạy ngay không.
    void Network.getNetworkStateAsync().then(setOnline);
    const sub = Network.addNetworkStateListener(setOnline);

    // Mở lại từ nền mà không có sự kiện mạng nào (sự kiện native có thể bị
    // lỡ khi app tắt màn) vẫn kiểm tra lại phiên.
    const appState = AppState.addEventListener('change', (next) => {
      if (next === 'active') {
        recheckSession();
        void queryClient.invalidateQueries({ queryKey: publicSettingsKeys.all });
      }
    });

    return () => {
      sub.remove();
      appState.remove();
    };
  }, []);

  return (
    <KeyboardProvider>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
          {/* Font hỏng thì vẫn mở app bằng font hệ thống, không kẹt ở splash. */}
          <RootNavigator appReady={fontsLoaded || !!fontError} />
        </ThemeProvider>
      </QueryClientProvider>
    </KeyboardProvider>
  );
}
