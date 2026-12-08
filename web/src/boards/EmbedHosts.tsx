import { useEffect, useState } from 'react';
import { api } from '../api';
import { Field, Modal, Spinner, Textarea, act, useLoad } from '../ui';

/** The addresses the "Einbettung" widget may show – a built-in list plus the agency's own (admins only). Applies to every sub-account. */
export function EmbedHosts({ onClose }: { onClose: () => void }) {
  const { data, error } = useLoad(() => api.get<{ defaults: string[]; custom: string[]; can_edit: boolean }>('/api/boards/embed-hosts'), []);
  const [text, setText] = useState('');
  useEffect(() => {
    if (data) setText(data.custom.join('\n'));
  }, [data]);
  return (
    <Modal
      title="Địa chỉ được phép nhúng"
      onClose={onClose}
      footer={
        <>
          <button className="btn secondary" onClick={onClose}>
            Đóng
          </button>
          {data?.can_edit && (
            <button
              className="btn"
              onClick={async () => {
                const hosts = text.split(/[\s,;]+/).filter(Boolean);
                if (await act(() => api.put('/api/boards/embed-hosts', { hosts }), 'Đã lưu')) onClose();
              }}
            >
              Lưu
            </button>
          )}
        </>
      }
    >
      <p className="muted small">Widget “Nhúng” chỉ hiện trang từ các địa chỉ này (luôn qua https). Gỡ một địa chỉ là tắt ngay trên mọi bảng.</p>
      {error && <p className="bd-error">{error}</p>}
      {!data && !error && <Spinner />}
      {data && (
        <>
          <h4 className="bd-h4">Luôn được phép</h4>
          <div className="chips">
            {data.defaults.map((h) => (
              <span key={h} className="chip">
                {h}
              </span>
            ))}
          </div>
          <Field label="Địa chỉ riêng (mỗi dòng một)" hint="VD: baocao.congty.vn – gồm cả trang con và subdomain.">
            <Textarea value={text} onChange={setText} rows={5} disabled={!data.can_edit} placeholder="baocao.example.org" />
          </Field>
        </>
      )}
    </Modal>
  );
}
