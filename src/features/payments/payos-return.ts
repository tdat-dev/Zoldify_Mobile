/**
 * Kiểm tra URL PayOS điều hướng tới có phải trang kết thúc thanh toán
 * (return/cancel) để đóng WebView về app thay vì tải trang web bên trong app.
 *
 * Backend hiện gán returnUrl/cancelUrl dạng `${SITE_URL}/payment/return` và
 * `${SITE_URL}/payment/cancel` (zoldify.com / staging.zoldify.com), ngoài
 * deep link `zoldify://`.
 */
export function isPayosReturnUrl(
  url: string,
  appScheme: string,
  webOrigin?: string,
): boolean {
  if (!url) return false;
  if (url.startsWith(`${appScheme}://`)) return true;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const path = parsed.pathname.toLowerCase();
    if (!path.startsWith('/payment/return') && !path.startsWith('/payment/cancel')) {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    if (host === 'zoldify.com' || host.endsWith('.zoldify.com')) return true;
    if (webOrigin) {
      const originHost = new URL(webOrigin).hostname.toLowerCase();
      if (host === originHost) return true;
    }
    return false;
  } catch {
    return false;
  }
}
