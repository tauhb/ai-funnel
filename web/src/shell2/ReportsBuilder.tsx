import { useState } from 'react';
import { Icon } from '../icons';
import { PageSuspense, lazyPages } from '../lazy';
import { ActionMenu } from '../ui';
import { BuilderTop } from '../pages/BuilderTop';
import { useReportMeta } from '../pages/ReportKit';
import { A } from './parts';
import { takeBuilderDraft } from './reports-model';
import './reports.css';

/**
 * The report builder of shell v2 on the editors' frame (builder-top.css): back to Báo cáo, the name to edit, Bảng/Biểu đồ
 * and Lưu on the right, CSV and the dashboard behind ⋯. The work area (source, chart type, measures, groups, filters,
 * range, live preview) is the classic builder (pages/ReportBuilder.tsx), drawn without its own head.
 *   reports/new                       a new report (?source=…, ?dashboard=…&widget=… as before)
 *   reports/new/<id>                  edit a saved report
 */

const { ReportBuilder } = lazyPages(() => import('../pages/ReportBuilder'), 'ReportBuilder');

export function ReportsBuilder({ reportId }: { reportId?: string }) {
  const { meta, error } = useReportMeta();
  const [initial] = useState(() => (reportId ? null : takeBuilderDraft()));
  const back = (
    <A to={reportId ? `reports/r/${reportId}` : 'reports'} className="icon-btn r2b-back">
      <Icon name="back" />
      <span className="sr-only">Về Báo cáo</span>
    </A>
  );
  return (
    <div className="bld r2b">
      {error ? (
        <>
          <BuilderTop back={back} title="Trình dựng báo cáo" />
          <p className="t2-empty r2b-msg">{error}</p>
        </>
      ) : !meta ? (
        <BuilderTop back={back} title="Trình dựng báo cáo" />
      ) : (
        <PageSuspense>
          <ReportBuilder
            key={`${reportId ?? 'new'}${location.search}`}
            meta={meta}
            reportId={reportId}
            initial={initial as never}
            frame={(f) => (
              <BuilderTop
                className="r2b-top"
                back={back}
                title={<input className="r2b-title" value={f.title} onChange={(e) => f.setTitle(e.target.value)} aria-label="Tên báo cáo" />}
                sub={<span className="bld-sub">{f.shared ? 'Báo cáo được chia sẻ – lưu thành bản sao để sửa' : f.sub}</span>}
              >
                <button type="button" className="btn secondary" onClick={f.toggleTable}>
                  <Icon name={f.table ? 'vizBar' : 'vizTable'} size={15} /> {f.table ? 'Biểu đồ' : 'Bảng'}
                </button>
                {f.updateWidget ? (
                  <button type="button" className="btn" onClick={f.updateWidget}>
                    Cập nhật widget
                  </button>
                ) : null}
                <button type="button" className={f.updateWidget ? 'btn secondary' : 'btn'} onClick={f.save}>
                  {f.saved ? 'Lưu' : 'Lưu vào thư viện'}
                </button>
                <ActionMenu label="Thêm thao tác">
                  <button className="btn secondary" onClick={f.csv}>
                    <Icon name="csv" size={15} /> Xuất CSV
                  </button>
                  {!f.updateWidget && (
                    <button className="btn secondary" onClick={f.toDashboard}>
                      <Icon name="grid" size={15} /> Thêm vào bảng tổng hợp
                    </button>
                  )}
                </ActionMenu>
              </BuilderTop>
            )}
          />
        </PageSuspense>
      )}
    </div>
  );
}
