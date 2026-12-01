export type PublicSettings = Record<string, string>;

/** Kiểm tra cờ bảo trì dạng chuỗi ('true' / 'false') từ bảng settings. */
export function isMaintenanceEnabled(settings?: PublicSettings | null): boolean {
  return settings?.maintenance_mode === 'true';
}
