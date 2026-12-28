import { useRef, useState } from 'react'
import DataTable from 'react-data-table-component'
import AdminTableEmpty from './AdminTableEmpty.jsx'

const tableStyles = {
  table: { style: { backgroundColor: 'transparent' } },
  tableWrapper: { style: { overflowX: 'auto' } },
  headRow: { style: { minHeight: '44px', borderBottom: '0', backgroundColor: '#0f6b3e' } },
  headCells: { style: { padding: '0 14px', color: '#fff', fontSize: '0.6875rem', fontWeight: '800', letterSpacing: '.06em', textTransform: 'uppercase' } },
  rows: { style: { minHeight: '48px', color: '#294c3a', fontSize: '0.75rem', backgroundColor: '#fff' }, stripedStyle: { backgroundColor: '#f5f9f6' }, highlightOnHoverStyle: { backgroundColor: '#eaf5ed', transitionDuration: '120ms' } },
  cells: { style: { padding: '10px 14px', borderBottom: '1px solid #e7efe9' } },
  pagination: { style: { minHeight: '48px', justifyContent: 'flex-end', padding: '0 12px', borderTop: '1px solid #e5ede7', color: '#64796b', fontSize: '0.6875rem' }, pageButtonsStyle: { color: '#0f6b3e', fill: '#0f6b3e', '&:disabled': { color: '#a6b4aa', fill: '#a6b4aa' }, '&:hover:not(:disabled)': { backgroundColor: '#e9f5ec' } } },
  noData: { style: { padding: '12px', backgroundColor: '#fff' } },
}

export default function AdminDataTable({ columns, data, emptyTitle, emptyDetail, keyField = 'id', defaultSortFieldId, defaultSortAsc = true, serverPagination, expandableRows = false, expandableRowsComponent, expandableRowsComponentProps, expandableRowDisabled, footerComponent, className = '' }) {
  const tableRef = useRef(null)
  const sortableColumns = columns.filter((column) => column.sortable && column.id != null && typeof column.name === 'string')
  const initialSortId = sortableColumns.some((column) => String(column.id) === String(defaultSortFieldId))
    ? String(defaultSortFieldId)
    : ''
  const [mobileSortId, setMobileSortId] = useState(initialSortId)
  const [mobileSortAsc, setMobileSortAsc] = useState(defaultSortAsc)

  function activateSort(columnId) {
    const header = [...(tableRef.current?.querySelectorAll('[role="columnheader"][data-column-id]') || [])]
      .find((element) => element.getAttribute('data-column-id') === String(columnId))
    header?.click()
  }

  function selectMobileSort(event) {
    const nextSortId = event.target.value
    setMobileSortId(nextSortId)
    if (nextSortId) {
      setMobileSortAsc(defaultSortAsc)
      activateSort(nextSortId)
    }
  }

  function toggleMobileSortDirection() {
    if (!mobileSortId) return
    activateSort(mobileSortId)
    setMobileSortAsc((current) => !current)
  }

  const responsiveColumns = columns.map((column) => ({
    ...column,
    cell: (row, rowIndex, renderedColumn, id) => {
      const content = typeof column.cell === 'function'
        ? column.cell(row, rowIndex, renderedColumn, id)
        : typeof column.selector === 'function'
          ? column.selector(row, rowIndex)
          : typeof column.selector === 'string'
            ? row[column.selector]
            : row[column.id]
      return (
        <div className="admin-data-table__mobile-cell">
          <span className="admin-data-table__mobile-label">{column.name}</span>
          <div className="admin-data-table__mobile-value">{content}</div>
        </div>
      )
    },
  }))

  return (
    <div ref={tableRef} className={`admin-data-table${className ? ` ${className}` : ''}`}>
      {sortableColumns.length > 0 && (
        <div className="admin-data-table__mobile-sort">
          <label>
            Sort by
            <select aria-label="Sort table by" value={mobileSortId} onChange={selectMobileSort}>
              {!mobileSortId && <option value="">Choose a field</option>}
              {sortableColumns.map((column) => <option key={column.id} value={String(column.id)}>{column.name}</option>)}
            </select>
          </label>
          <button
            type="button"
            className="admin-button admin-button--quiet-dark"
            aria-label={mobileSortAsc ? 'Switch to descending order' : 'Switch to ascending order'}
            disabled={!mobileSortId}
            onClick={toggleMobileSortDirection}
          >
            {mobileSortAsc ? 'Ascending' : 'Descending'}
          </button>
        </div>
      )}
      <DataTable
        columns={responsiveColumns}
        data={data}
        keyField={keyField}
        customStyles={tableStyles}
        pagination
        paginationPosition="bottom"
        paginationPerPage={serverPagination?.perPage || 10}
        paginationRowsPerPageOptions={[5, 10, 20, 50]}
        paginationComponentOptions={{ rowsPerPageText: 'Rows per page:', rangeSeparatorText: 'of', noRowsPerPage: false }}
        noDataComponent={<AdminTableEmpty title={emptyTitle} detail={emptyDetail} />}
        defaultSortFieldId={defaultSortFieldId}
        defaultSortAsc={defaultSortAsc}
        paginationServer={Boolean(serverPagination)}
        paginationTotalRows={serverPagination?.totalRows}
        paginationPage={serverPagination?.page}
        onChangePage={serverPagination?.onPageChange}
        onChangeRowsPerPage={serverPagination?.onRowsPerPageChange}
        expandableRows={expandableRows}
        expandableRowsComponent={expandableRowsComponent}
        expandableRowsComponentProps={expandableRowsComponentProps}
        expandableRowDisabled={expandableRowDisabled}
        footerComponent={footerComponent}
        striped
        highlightOnHover
        responsive
      />
    </div>
  )
}
