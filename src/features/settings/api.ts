import { useQuery } from '@tanstack/react-query';

import http from '@/lib/api/client';
import type { ApiResponse } from '@/api';
import type { PublicSettings } from './maintenance';

export { isMaintenanceEnabled, type PublicSettings } from './maintenance';

export const publicSettingsKeys = {
  all: ['public-settings'] as const,
};

async function fetchPublicSettings(): Promise<PublicSettings> {
  const res = await http.get<ApiResponse<PublicSettings>>('/settings/public');
  return res.data.data ?? {};
}

/** Cài đặt công khai từ Admin (tên sàn, mô tả, email liên hệ, chế độ bảo trì). */
export function usePublicSettings() {
  return useQuery({
    queryKey: publicSettingsKeys.all,
    queryFn: fetchPublicSettings,
    staleTime: 60 * 1000,
    retry: 1,
  });
}
