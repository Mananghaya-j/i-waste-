export default function AdminTableEmpty({ title, detail }) {
  return (
    <div className="admin-table-empty" role="status">
      <div className="admin-table-empty__visual" aria-hidden="true">
        <span className="admin-table-empty__orbit admin-table-empty__orbit--outer" />
        <span className="admin-table-empty__orbit admin-table-empty__orbit--inner" />
        <span className="admin-table-empty__satellite admin-table-empty__satellite--top">▤</span>
        <span className="admin-table-empty__satellite admin-table-empty__satellite--left">▱</span>
        <span className="admin-table-empty__satellite admin-table-empty__satellite--right">▦</span>
        <svg className="admin-table-empty__document" viewBox="0 0 48 56">
          <path d="M9 2h20l11 11v39H9z" />
          <path d="M29 2v12h11M16 27h17M16 34h17M16 41h12" />
        </svg>
      </div>
      <strong>{title}</strong>
      <span>{detail}</span>
    </div>
  )
}
