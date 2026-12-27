import { useContext } from 'react';
import { lazyPages } from '../lazy';
import { SessionCtx } from '../session';
import { shellVersion } from './flag';

/**
 * Route shop/<tab>: in shell v2 the store tabs beside Đơn hàng (ShopStore.tsx) – what is on the store, collections,
 * settings – and abandoned carts as a tab of Đơn hàng; ?view=full keeps the classic store page (pages/Shop.tsx).
 */
const { ShopStore } = lazyPages(() => import('./ShopStore'), 'ShopStore');
const { OrdersPage } = lazyPages(() => import('./OrdersBoard'), 'OrdersPage');
const { Shop: Classic } = lazyPages(() => import('../pages/Shop'), 'Shop');

export function Shop({ tab }: { tab?: string }) {
  const s = useContext(SessionCtx);
  const v2 = !!s && shellVersion(s.user as { ui_shell?: unknown }) === 'v2' && new URLSearchParams(location.search).get('view') !== 'full';
  if (v2 && (tab === 'products' || tab === 'collections' || tab === 'coupons' || tab === 'reviews' || tab === 'shipping' || tab === 'site' || tab === 'settings')) return <ShopStore key={tab} tab={tab} />;
  if (v2 && (!tab || tab === 'orders' || tab === 'abandoned')) return <OrdersPage key={tab ?? ''} start={tab === 'abandoned' ? 'carts' : undefined} />;
  return <Classic tab={tab} />;
}
