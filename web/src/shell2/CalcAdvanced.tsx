import { useMemo } from 'react';
import type { CalcInput } from '../../../server/services/calc-engine';
import { CalcContext, type CalcCtx } from '../pages/CalcKit';
import { CalcInputs } from '../pages/CalcInputs';
import '../pages/calc.css';
import './calc2.css';

/**
 * The "Nâng cao" block of Máy tính lợi nhuận (CalcHome.tsx): every input group of the former page (plans, add-ons, customers,
 * VAT, variable and fixed costs, taxes, matrix), bound to the same input. Loaded only when the block is opened, so the
 * screen's own chunk stays small; the former page keeps its own chunk.
 */
export function CalcAdvanced({ input, set, update }: { input: CalcInput; set: CalcCtx['set']; update: CalcCtx['update'] }) {
  const ctx = useMemo<CalcCtx>(() => ({ input, set, update }), [input, set, update]);
  return (
    <CalcContext.Provider value={ctx}>
      <div className="cx-adv">
        <CalcInputs />
      </div>
    </CalcContext.Provider>
  );
}
