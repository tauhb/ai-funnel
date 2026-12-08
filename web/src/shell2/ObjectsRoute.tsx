import { lazyPages } from '../lazy';

/**
 * Routes objects[/key[/id]] and properties[/object]: the screens of shell v2 (ObjectsHome.tsx, FieldsHome.tsx) unless ?view=full
 * asks for the classic pages (pages/Objects.tsx, pages/Properties.tsx). Decided here rather than in main.tsx, so the first
 * download does not grow; all four load on demand.
 */
const { ObjectsHome } = lazyPages(() => import('./ObjectsHome'), 'ObjectsHome');
const { FieldsHome } = lazyPages(() => import('./FieldsHome'), 'FieldsHome');
const { ObjectsPage: ClassicObjects } = lazyPages(() => import('../pages/Objects'), 'ObjectsPage');
const { Properties: ClassicProperties } = lazyPages(() => import('../pages/Properties'), 'Properties');

export function ObjectsPage({ route, v2 }: { route: string[]; v2?: boolean }) {
  return v2 ? <ObjectsHome path={route} /> : <ClassicObjects route={route} />;
}

export function Properties({ object, v2 }: { object?: string; v2?: boolean }) {
  return v2 ? <FieldsHome object={object} /> : <ClassicProperties object={object} />;
}
