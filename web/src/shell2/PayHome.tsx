import { DunningHome } from './DunningHome';
import { PaymentPlansHome } from './PaymentPlansHome';

/**
 * Trả góp and Nhắc nợ of the new frame load as one chunk (they link to each other with small tabs): `route` is the whole
 * route, payment-plans[/…] or dunning[/…]. One lazy entry in main.tsx keeps the first download small.
 */
export function PayHome({ path }: { path: string[] }) {
  return path[0] === 'dunning' ? <DunningHome path={path.slice(1)} /> : <PaymentPlansHome path={path.slice(1)} />;
}
